// The column under what waits for the owner, at the top right: every piece of work in flight, each with its short
// name, how it is going and what it is doing now (plan/26-several-at-once.md). Shown once more than one thing is
// going on, so work beside is never invisible. Pressing a chip opens that work in a card above it (work-room.ts):
// its steps as they happen and its words as they are written. Its icon in the top bar puts the column away.
import { focusProps } from "../focus.ts";
import { Icon, ProposalRow, QueuePoints } from "@egg/blocks";
import { modelQuotaLabel, type OwnerRequest, type RunStatus, type WorkQuestion } from "@egg/schema";
import { useEffect, useRef, useState } from "react";
import { post } from "../api.ts";
import { getState, go, hideWork, setState, talkTo, toast, useStore } from "../state.ts";
import { Linked } from "./Linked.tsx";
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
  const other = useStore(s => s.otherDecisions.find(r => r.id === s.watching));
  // What was asked and is not done stays in view until it is done or dropped, whether or not anything works on it.
  const left = requests.filter((r) => r.status !== "working" || !items.some((w) => w.run === r.run));
  if (other && !left.some(r => r.id === other.id)) left.push(other);
  const steps = new Map(left.filter(r => r.pendingStep).map(r => {
    const step = r.pendingStep!;
    const child = left.find(q => q.id === step.id);
    const run = items.find(w => w.run === step.run && !w.ended);
    const asks = !!(child?.questions?.some(q => !q.optional) || child?.note === "Waiting for you" || child?.options.length || run?.asking);
    return [r.id, { target: child?.id ?? run?.run, child, run, asks }] as const;
  }));
  return { items, left, steps, watching, open: items.find((w) => w.run === watching), openAsk: left.find((r) => r.id === watching) };
}

function partialReport(r: OwnerRequest): boolean {
  return !!r.completionCheck || !!r.nextStep || r.note === "Completion unconfirmed" || r.note === "Part of it is left";
}

function requestMark(r: OwnerRequest, childAsks = false) {
  if (childAsks) return "waiting";
  if (r.questions?.length) return r.questions.every(q => q.optional) ? "report" : "waiting";
  if (r.pendingStep || r.note === "Waiting for helper") return "report";
  if (r.status === "waiting") return "waiting";
  return partialReport(r) ? "report" : "open";
}

/** Whether there is work to show: more than one thing going on, something beside, or something asked and not done. */
function hasWork({ items, left, open }: ReturnType<typeof useOpen>): boolean {
  return items.length > 1 || items.some((w) => w.beside) || !!open || left.length > 0;
}

/** Shows or hides the work column. The bell signals requests for the owner's attention. */
export function WorkToggle() {
  const work = useOpen();
  const hidden = useStore((s) => s.workHidden);
  if (!hasWork(work)) return null;
  return <button type="button" className="egg-icon-button work-toggle" aria-label="Work" aria-pressed={!hidden} onClick={() => hideWork(!hidden)}><Icon name="list-checks" size={16} filled={!hidden} /></button>;
}

export function WorkRow() {
  const work = useOpen();
  const { items, left, steps, watching, open, openAsk } = work;
  const hidden = useStore((s) => s.workHidden);
  const row = useRef<HTMLDivElement>(null);
  const step = openAsk && steps.get(openAsk.id);
  const content = open ? <WorkPanel key={`card-${open.run}`} w={open} /> : openAsk ? <RequestPanel key={`card-${openAsk.id}`} r={openAsk} step={step} /> : null;
  const panel = content && <dialog open role="presentation" className="work-frame" key={`frame-${watching}`}
    onClick={e => {
      if (e.target !== e.currentTarget) return;
      const box = e.currentTarget.getBoundingClientRect();
      if (e.clientX < box.left || e.clientX > box.right || e.clientY < box.top || e.clientY > box.bottom) watch(null);
    }} onCancel={e => { e.preventDefault(); watch(null); }}>{content}</dialog>;
  useMakeRoom(row, panel ? watching : null);
  // The panel goes with its work.
  useEffect(() => { if (watching && !open && !openAsk) setState({ watching: null }); }, [watching, open, openAsk]);
  // Escape, or a press anywhere but the chips and the panel, closes it.
  useEffect(() => {
    if (!watching) return;
    const down = (e: MouseEvent) => { if (!(e.target as Element | null)?.closest?.(".work-frame, .work-chip, .work-toggle, .chrome-talk")) watch(null); };
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") watch(null); };
    addEventListener("mousedown", down, true);
    addEventListener("keydown", key);
    return () => { removeEventListener("mousedown", down, true); removeEventListener("keydown", key); };
  }, [watching]);
  if (hidden || !hasWork(work)) return null;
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
        }), ...left.map((r) => ({ key: r.id, amber: requestMark(r, steps.get(r.id)?.asks) !== "report", el: (
          <button key={r.id} {...focusProps("task", r.id, r.title)} type="button" role="listitem" className="work-chip" data-work={r.id} data-state={requestMark(r, steps.get(r.id)?.asks)} aria-pressed={watching === r.id} aria-label={`${r.title}: ${requestState(r, steps.get(r.id))}`} onClick={() => watch(watching === r.id ? null : r.id)}>
            {r.hatchling !== "h_first" && <Face id={r.hatchling} size={16} />}
            <Mark state="open" goal={r.goal} />
            <span className="work-title">{r.title}</span>
            <span className="work-doing">{requestState(r, steps.get(r.id))}</span>
          </button>
        ) }))].sort((a, b) => Number(b.amber) - Number(a.amber)).flatMap((c) => (c.key === watching && panel ? [panel, c.el] : [c.el]))}
        {/* Every task, done ones too, on a board of its own (plan/56-task-board.md). */}
        <button type="button" className="work-chip work-all" onClick={() => { watch(null); go({ overlay: "board" }); }}><Icon name="columns-3" size={13} />View all</button>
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

type StepStatus = { target?: string; child?: OwnerRequest; run?: Item; asks: boolean };

function requestState(r: OwnerRequest, step?: StepStatus): string {
  if (step?.asks) return "Waiting for your answer";
  if (r.questions?.length) return r.questions[0]!.question;
  const quota = modelQuotaLabel(r.pendingStep?.state === "blocked" ? step?.child?.note : r.note);
  if (quota) return quota;
  if (r.pendingStep) {
    switch (r.pendingStep.state) {
      case "blocked": return "Helper’s step is blocked";
      case "queued": return "Queued for the helper";
      case "checking": return "Checking the helper’s work";
      case "running": return step?.run ? STATE[step.run.status] ?? "Helper working" : "Awaiting helper result";
      default: return "Waiting for helper";
    }
  }
  if (r.completionCheck === "checking") return "Opal is verifying the result";
  if (r.retryAt !== undefined) return "Opal will try again";
  if (r.completionCheck === "unconfirmed") return "Verification blocked";
  if (r.nextStep || r.note === "Part of it is left") return "Partly finished";
  if (r.note === "Completion unconfirmed") return "Awaiting verification";
  if (r.note === "Pick another way") return "Waiting for your choice";
  return r.note ?? (r.status === "working" ? "Working" : "Open");
}

/**
 * Something asked that is not done: what it was, why it is not done, and the ways on. Automatic retries make it a goal,
 * tried another way each time until it is reached; its words can be rewritten first, or one of the ways that come
 * closest picked as the new goal (plan/26-several-at-once.md).
 */
function RequestPanel({ r, step }: { r: OwnerRequest; step?: StepStatus }) {
  const childAsks = step?.asks;
  const blockedChild = r.pendingStep?.state === "blocked" ? step?.child : undefined;
  const report = blockedChild?.said || r.said;
  const stepTarget = step?.target;
  // Its hatchling asked the owner something: the panel is for the answer, which it goes on with.
  const questions = r.questions ?? [];
  const proposals = useStore(s => s.proposals).filter(p => r.run && p.run === r.run && p.status === "waiting");
  const asks = !proposals.length && !questions.length && r.status === "waiting" && r.note === "Waiting for you";
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(asks ? "" : r.text);
  useEffect(() => { setEditing(false); setText(asks ? "" : r.text); }, [r.id, r.text, asks]);
  const sending = useRef(false);
  const send = async (words?: string, action: "answer" | "goal" | "again" | "drop" = asks ? "answer" : "goal") => {
    if (sending.current || ((action === "answer" || words !== undefined) && !words?.trim())) return;
    sending.current = true;
    try {
      const result = await post<{ started?: boolean; dropped?: boolean }>(`/api/requests/${r.id}/${action}`, { text: words?.trim() });
      if (!(result.started || result.dropped)) toast(action === "drop" ? "Could not close this request" : "Could not resume this request");
      else if (getState().watching === r.id) watch(null);
    } catch (error) {
      toast(error instanceof Error ? error.message : "Could not send");
    } finally {
      sending.current = false;
    }
  };
  const hasAlternatives = !questions.length && !asks && r.options.length > 0;
  const retryLabel = r.goal ? "Retry current goal" : "Make goal and continue";
  const plain = r.status === "open" && !r.goal;
  const partial = partialReport(r);
  const retry = r.retryAt === undefined && !questions.length && r.status === "open" && !hasAlternatives && !partial;
  return (
    <section className="work-panel" aria-label={r.title} data-state={requestMark(r, childAsks)}>
      <header className="work-panel-head">
        <Who id={r.hatchling} />
        <Mark state="open" goal={r.goal} />
        <div className="work-request-heading">
          <span className="work-caption">{r.goal ? "Current goal" : partial && !questions.length ? "Work update" : "Request"}</span>
          <span className="work-panel-title">{r.title}</span>
          <span className="work-panel-state">{questions.length ? (questions.every(q => q.optional) ? "Optional follow-ups" : "Waiting for your answer") : requestState(r, step)}</span>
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
              onClick={() => void send(text === r.text ? undefined : text, "goal")}>{text === r.text ? retryLabel : "Save goal and retry"}</button>
            <button type="button" className="egg-button" onClick={() => { setEditing(false); setText(r.text); }}>Cancel</button>
          </div>
        </>
      ) : (
        <>
          {!questions.length && !childAsks && r.completionCheck === "pending" && <div className="work-caption">Opal will check when the helper is free.</div>}
          {!questions.length && r.completionCheck === "unconfirmed" && <div className="work-field">
            <span>{r.note?.startsWith("Requested ") ? r.note : "Opal checked and couldn’t confirm the result."}</span>
            <button type="button" className="egg-button" onClick={() => void send(undefined, "again")}>Check again</button>
          </div>}
          {r.pendingStep && <div className="work-field">
            {r.pendingStep.title && <span>{r.pendingStep.title}</span>}
            {r.pendingStep.state === "blocked" && step?.child?.note && !childAsks && <span className="work-caption">{step.child.nextStep ?? (step.child.note !== report ? step.child.note : null)}</span>}
            {stepTarget && <button className="egg-button" type="button" onClick={() => watch(stepTarget)}>{childAsks ? "Answer question" : "View helper’s work"}</button>}
          </div>}
          {proposals.map(p => <ProposalRow key={p.id} p={p} />)}
          {questions.map(q => <QuestionCard key={q.askId} question={q} />)}
          {hasAlternatives && <GoalChoices options={r.options} onRetry={send} />}
          {asks && <fieldset className="work-decision">
            <legend>{r.said || "Your answer"}</legend>
            {r.options.length ? <Choices options={r.options} onAnswer={([answer]) => void send(answer)} />
              : <form onSubmit={e => { e.preventDefault(); void send(text); }}>
                  <textarea className="work-words work-goal-text" aria-label="Your answer" placeholder="Your answer…" autoFocus value={text} onChange={e => setText(e.target.value)}
                    onKeyDown={e => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); void send(text); } }} />
                  <button type="submit" className="egg-button answer-send" data-tone="accent" disabled={!text.trim()}>Send answer</button>
                </form>}
          </fieldset>}
          {retry && <fieldset className="work-decision">
            <legend>Try {r.goal ? "this goal" : "this request"} again?</legend>
            <div className="work-ask-options">
              <button type="button" className="egg-button" onClick={() => void send(undefined, r.goal ? "goal" : "again")}>{r.goal ? "Resume automatic attempts" : "Try once more"}</button>
              <button type="button" className="egg-button" onClick={() => watch(null)}>Leave for later</button>
            </div>
          </fieldset>}
          {r.ownerWords ? <div><div className="work-caption">You asked</div><div className="work-said">{r.ownerWords}</div></div>
            : r.queue && <div><div className="work-caption">Requested work</div><QueuePoints text={r.queue} /></div>}
          {r.nextStep && <div className="work-said">{r.nextStep}</div>}
          {report && !asks && report.trim() !== r.nextStep && !questions.some(q => q.question === report) && <div><div className="work-caption">Last update</div>
            <div className="work-said"><Linked text={report.replace(/\*\*([^*\n]+)\*\*/g, "$1")} /></div>
          </div>}
          {r.status !== "working" && <details className="work-request-details">
            <summary>{r.goal ? "Goal details" : "Request details"}</summary>
            {r.ownerWords && r.queue && <QueuePoints text={r.queue} />}
            {!r.queue && r.text !== r.ownerWords && <div className="work-said">{r.text}</div>}
            {(plain || (r.goal && r.status !== "done")) && <button type="button" className="egg-button" onClick={() => setEditing(true)}>{r.goal ? "Edit goal" : "Set a goal"}</button>}
            {r.status === "open" && !questions.length && <fieldset className="work-decision">
              <legend>Stop all further work on this {r.goal ? "goal" : "request"}?</legend>
              <div className="work-caption">Anything already saved stays in place.</div>
              <button type="button" className="egg-button" onClick={() => void send(undefined, "drop")}>Stop all further work</button>
            </fieldset>}
          </details>}
        </>
      )}
    </section>
  );
}

/** A saved or live question and the answers that belong to its ID. */
function QuestionCard({ question: q }: { question: WorkQuestion }) {
  const answer = async (picks: string[]) => {
    try {
      const result = await post<{ ok: boolean }>("/api/answer", { askId: q.askId, option: picks });
      if (!result.ok) toast("This question is no longer open");
    } catch { toast("Could not send your answer"); }
  };
  return <fieldset className="work-decision">
    <legend>{q.question}</legend>
    <Choices options={q.options} several={q.several} onAnswer={picks => void answer(picks)} />
  </fieldset>;
}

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
        <span className="work-panel-state">{live ? w.line || (w.status === "checking" ? "Checking work" : "Working") : STATE[w.status] ?? ""}</span>
        {!w.ended && <button type="button" className="egg-icon-button" aria-label={`Stop ${w.title}`} data-tip="Stop" onClick={() => void post(`/api/runs/${w.run}/stop`).catch(() => undefined)}><Icon name="square" size={12} /></button>}
        <button type="button" className="egg-icon-button" aria-label="Close" onClick={() => watch(null)}><Icon name="x" size={13} /></button>
      </header>
      {w.asking && !w.ended && <QuestionCard key={w.asking.askId} question={w.asking} />}
      {w.queue && <QueuePoints text={w.queue} />}
      {(steps.length > 0 || (live && log.thinking)) && (
        <ol className="work-steps" start={log.steps.length - steps.length + 1}>
          {steps.map((s, i) => <li key={`${i}-${s}`} data-now={(live && !log.thinking && i === steps.length - 1) || undefined}>{s}</li>)}
          {live && log.thinking && <li data-now>Thinking</li>}
        </ol>
      )}
      {log.text.trim() && <div className="work-words"><QueuePoints text={log.text.trim()} /></div>}
    </section>
  );
}
