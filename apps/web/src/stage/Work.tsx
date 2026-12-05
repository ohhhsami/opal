// The column under what waits for the owner, at the top right: every piece of work in flight, each with its short
// name, how it is going and what it is doing now (plan/26-several-at-once.md). Shown once more than one thing is
// going on, so work beside is never invisible. Pressing a chip opens that work in a card above it (work-room.ts):
// its steps as they happen and its words as they are written. Its icon in the top bar puts the column away.
import { focusProps } from "../focus.ts";
import { Icon, QueuePoints } from "@egg/blocks";
import type { OwnerRequest, RunStatus } from "@egg/schema";
import { useEffect, useRef, useState } from "react";
import { post } from "../api.ts";
import { getState, hideWork, setState, talkTo, toast, useStore } from "../state.ts";
import { Face } from "./Face.tsx";
import { GoalChoices } from "./GoalChoices.tsx";
import { Choices } from "./Choices.tsx";
import { useRunLog } from "./work.ts";
import { remember, useMakeRoom } from "./work-room.ts";
import "./work.css";

const STATE: Partial<Record<RunStatus, string>> = { queued: "Waiting for a place", waiting: "Waiting for you", paused: "Put down", checking: "Landing", done: "Done", failed: "Failed", stopped: "Stopped", "over-budget": "Over budget" };

type Item = ReturnType<typeof useItems>[number];
function useItems() {
  const work = useStore((s) => s.work);
  return Object.entries(work).flatMap(([hatchling, list]) => list.map((w) => ({ ...w, hatchling })));
}
const stateOf = (w: Item) => (w.ended ? (w.status === "done" ? "done" : "ended") : w.status);

/** Opens a piece of work above its chip, or closes it (null). */
export function watch(run: string | null): void {
  if (getState().watching === run) return;
  remember();
  // Opening a piece of work brings the column back if it was put away.
  setState(run && getState().workHidden ? { watching: run, workHidden: false } : { watching: run });
}

/** What is open to watch, if anything: a piece of work, or something asked that is not done. */
function useOpen() {
  const items = useItems();
  const watching = useStore((s) => s.watching);
  const requests = useStore((s) => s.requests);
  // What was asked and is not done stays in view until it is done or dropped, whether or not anything works on it.
  const left = requests.filter((r) => r.status !== "working" || !items.some((w) => w.run === r.run));
  return { items, left, watching, open: items.find((w) => w.run === watching), openAsk: left.find((r) => r.id === watching) };
}

/** Whether there is work to show: more than one thing going on, something beside, or something asked and not done. */
function useAny(): { any: boolean; amber: boolean } {
  const { items, left, open } = useOpen();
  return { any: items.length > 1 || items.some((w) => w.beside) || !!open || left.length > 0, amber: left.length > 0 || items.some((w) => stateOf(w) === "waiting") };
}

/**
 * The work's icon in the top bar, there while there is any. Pressing it puts the column of chips away, and again
 * brings it back (the owner, 2026-12-04: the chips covered what was under them). Put away, it carries a dot:
 * accent while something works, amber when something waits on the owner.
 */
export function WorkToggle() {
  const { any, amber } = useAny();
  const hidden = useStore((s) => s.workHidden);
  if (!any) return null;
  return <button type="button" className="egg-icon-button work-toggle" aria-label="Work" aria-pressed={!hidden} data-dot={hidden || undefined} data-tone={hidden && amber ? "amber" : undefined} onClick={() => hideWork(!hidden)}><Icon name="list-checks" size={16} filled={!hidden} /></button>;
}

export function WorkRow() {
  const { items, left, watching, open, openAsk } = useOpen();
  const hidden = useStore((s) => s.workHidden);
  const row = useRef<HTMLDivElement>(null);
  const panel = open ? <WorkPanel key={`card-${open.run}`} w={open} /> : openAsk ? <RequestPanel key={`card-${openAsk.id}`} r={openAsk} /> : null;
  useMakeRoom(row, panel ? watching : null);
  // The panel goes with its work.
  useEffect(() => { if (watching && !open && !openAsk) setState({ watching: null }); }, [watching, open, openAsk]);
  // Escape, or a press anywhere but the chips and the panel, closes it.
  useEffect(() => {
    if (!watching) return;
    const down = (e: MouseEvent) => { if (!(e.target as Element | null)?.closest?.(".work-panel, .work-chip, .work-toggle, .chrome-talk")) watch(null); };
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") watch(null); };
    addEventListener("mousedown", down, true);
    addEventListener("keydown", key);
    return () => { removeEventListener("mousedown", down, true); removeEventListener("keydown", key); };
  }, [watching]);
  if (hidden || !(items.length > 1 || items.some((w) => w.beside) || open || left.length)) return null;
  return (
    <div className="work-row" role="list" aria-label="Work in flight" ref={row}>
        {/* What waits on the owner, the amber chips, comes first (the owner, 2026-12-03). */}
        {[...items.map((w) => {
          const state = stateOf(w);
          // What it does now, in its own few words, or how it waits.
          const doing = w.ended ? null : w.status === "running" || w.status === "checking" ? w.line : STATE[w.status] ?? null;
          return { key: w.run, amber: state === "waiting", el: (
            <button key={w.run} {...focusProps("task", w.run, w.title)} type="button" role="listitem" className="work-chip" data-work={w.run} data-state={state} aria-pressed={watching === w.run} aria-label={`${w.title}: ${doing ?? "Working"}`} onClick={() => watch(watching === w.run ? null : w.run)}>
              {w.hatchling !== "h_first" && <Face id={w.hatchling} size={16} />}
              <Mark state={state} goal={w.goal} />
              <span className="work-title">{w.title}</span>
              {doing && <span className="work-doing">{doing}</span>}
            </button>
          ) };
        }), ...left.map((r) => ({ key: r.id, amber: true, el: (
          <button key={r.id} {...focusProps("task", r.id, r.title)} type="button" role="listitem" className="work-chip" data-work={r.id} data-state={r.status === "waiting" ? "waiting" : "open"} aria-pressed={watching === r.id} aria-label={`${r.title}: ${r.note ?? "Not done"}`} onClick={() => watch(watching === r.id ? null : r.id)}>
            {r.hatchling !== "h_first" && <Face id={r.hatchling} size={16} />}
            <Mark state="open" goal={r.goal} />
            <span className="work-title">{r.title}</span>
            <span className="work-doing">{r.note ?? "Not done"}</span>
          </button>
        ) }))].sort((a, b) => Number(b.amber) - Number(a.amber)).flatMap((c) => (c.key === watching && panel ? [panel, c.el] : [c.el]))}
    </div>
  );
}

/** How it goes: a dot, a ring, a tick or a cross. A goal carries a target in its place, coloured the same way. */
function Mark({ state, goal }: { state: string; goal?: boolean }) {
  if (goal && state !== "done" && state !== "ended") return <span className="work-goal" aria-label="Goal"><Icon name="target" size={13} /></span>;
  return <span className="work-mark" aria-hidden>{state === "done" ? <Icon name="check" size={11} /> : state === "ended" ? <Icon name="x" size={11} /> : null}</span>;
}

/** A helper's work names who does it: its face, which opens its conversation, where everything it said is. */
function Who({ id }: { id: string }) {
  if (id === "h_first") return null;
  return <button type="button" className="work-who" aria-label="Open conversation" onClick={() => { watch(null); talkTo(id); }}><Face id={id} size={20} /></button>;
}

/**
 * Something asked that is not done: what it was, why it is not done, and the ways on. Automatic retries make it a goal,
 * tried another way each time until it is reached; its words can be rewritten first, or one of the ways that come
 * closest picked as the new goal (plan/26-several-at-once.md).
 */
function RequestPanel({ r }: { r: OwnerRequest }) {
  // Its hatchling asked the owner something: the panel is for the answer, which it goes on with.
  const asks = r.status === "waiting" && r.note === "Waiting for you" && !!r.said;
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(asks ? "" : r.text);
  useEffect(() => { setEditing(false); setText(asks ? "" : r.text); }, [r.id, r.text, asks]);
  const sending = useRef(false);
  const send = async (words?: string) => {
    if (sending.current || ((asks || words !== undefined) && !words?.trim())) return;
    sending.current = true;
    try {
      const result = await post<{ started: boolean }>(`/api/requests/${r.id}/${asks ? "answer" : "goal"}`, { text: words?.trim() });
      if (!result.started) toast("Could not resume this request");
      else if (getState().watching === r.id) watch(null);
    } catch (error) {
      toast(error instanceof Error ? error.message : "Could not send");
    } finally {
      sending.current = false;
    }
  };
  const hasAlternatives = !asks && r.options.length > 0;
  const retryLabel = r.goal ? "Retry current goal" : "Retry automatically";
  return (
    <section className="work-panel" aria-label={r.title} data-state={r.status === "waiting" ? "waiting" : "open"}>
      <header className="work-panel-head">
        <Who id={r.hatchling} />
        <Mark state="open" goal={r.goal} />
        <div className="work-request-heading">
          <span className="work-caption">{r.goal ? "Current goal" : "Request"}</span>
          <span className="work-panel-title">{r.title}</span>
          <span className="work-panel-state">{r.note === "Pick another way" ? "Waiting for your choice" : r.note ?? "Not done"}</span>
        </div>
        <button type="button" className="egg-icon-button" aria-label="Close" onClick={() => watch(null)}><Icon name="x" size={13} /></button>
      </header>
      {editing ? (
        <>
          <label className="work-field"><span className="work-caption">Goal instructions</span>
            <textarea className="work-words work-goal-text" aria-label="Goal" autoFocus value={text} onChange={e => setText(e.target.value)} />
          </label>
          <div className="work-ask-options">
            <button type="button" className="egg-button" data-tone="accent" disabled={!text.trim()}
              onClick={() => void send(text === r.text ? undefined : text)}>{text === r.text ? retryLabel : "Save goal and retry"}</button>
            <button type="button" className="egg-button" onClick={() => { setEditing(false); setText(r.text); }}>Cancel</button>
          </div>
        </>
      ) : (
        <>
          {r.queue && <div><div className="work-caption">Planned work</div><QueuePoints text={r.queue} /></div>}
          {r.said && <div><div className="work-caption">{asks ? "Question for you" : "Outcome of last attempt"}</div>
            <div className="work-said"><QueuePoints text={r.said} /></div>
          </div>}
          {hasAlternatives && <GoalChoices options={r.options} onRetry={send} />}
          {asks && (r.options.length > 0
            ? <Choices options={r.options} onAnswer={([answer]) => void send(answer)} />
            : <label className="work-field"><span className="work-caption">Your answer</span>
                <textarea className="work-words work-goal-text" autoFocus value={text} onChange={e => setText(e.target.value)}
                  onKeyDown={e => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); void send(text); } }} />
              </label>)}
          <div className="work-ask-options">
            {asks && !r.options.length && <button type="button" className="egg-button" data-tone="accent" disabled={!text.trim()} onClick={() => void send(text)}>Send answer</button>}
            {!asks && !hasAlternatives && <button type="button" className="egg-button" data-tone="accent" onClick={() => void send()}>{retryLabel}</button>}
            {!asks && !r.goal && <button type="button" className="egg-button" onClick={() => { watch(null); void post(`/api/requests/${r.id}/again`).catch(() => undefined); }}>Retry once</button>}
            {!asks && <button type="button" className="egg-button" onClick={() => setEditing(true)}>Edit goal</button>}
            <button type="button" className="egg-button" onClick={() => { watch(null); void post(`/api/requests/${r.id}/drop`).catch(() => undefined); }}>{r.goal ? "Stop pursuing goal" : "Drop request"}</button>
          </div>
        </>
      )}
    </section>
  );
}

/** One piece of work, open to watch: what it has done, what it does now, what it has written so far. */
function WorkPanel({ w }: { w: Item }) {
  const log = useRunLog(w.run);
  const state = stateOf(w);
  const live = !w.ended && (w.status === "running" || w.status === "checking");
  const steps = log.steps.slice(-5);
  return (
    <section className="work-panel" aria-label={w.title} data-state={state}>
      <header className="work-panel-head">
        <Who id={w.hatchling} />
        <Mark state={state} goal={w.goal} />
        <span className="work-panel-title">{w.title}</span>
        {/* While it works, its steps say what it does. Otherwise, how it waits or how it ended. */}
        <span className="work-panel-state">{live ? "" : STATE[w.status] ?? ""}</span>
        {!w.ended && <button type="button" className="egg-icon-button" aria-label={`Stop ${w.title}`} data-tip="Stop" onClick={() => void post(`/api/runs/${w.run}/stop`).catch(() => undefined)}><Icon name="square" size={12} /></button>}
        <button type="button" className="egg-icon-button" aria-label="Close" onClick={() => watch(null)}><Icon name="x" size={13} /></button>
      </header>
      {w.queue && <QueuePoints text={w.queue} />}
      {(steps.length > 0 || (live && log.thinking)) && (
        <ol className="work-steps" start={log.steps.length - steps.length + 1}>
          {steps.map((s, i) => <li key={`${i}-${s}`} data-now={(live && !log.thinking && i === steps.length - 1) || undefined}>{s}</li>)}
          {live && log.thinking && <li data-now>Thinking</li>}
        </ol>
      )}
      {log.text.trim() && <div className="work-words"><QueuePoints text={log.text.trim()} /></div>}
      {w.asking && !w.ended && (
        <div className="work-ask">
          <span className="work-ask-question">{w.asking.question}</span>
          <Choices key={w.asking.askId} options={w.asking.options} several={w.asking.several} onAnswer={(picks) => void post("/api/answer", { askId: w.asking!.askId, option: picks }).catch(() => undefined)} />
        </div>
      )}
    </section>
  );
}
