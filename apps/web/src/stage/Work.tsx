// The row above the line: every piece of work in flight, each with its short name, how it is going and what it is
// doing now (plan/26-several-at-once.md). Shown once more than one thing is going on, so work beside is never
// invisible. Pressing a chip opens that work to watch: its steps as they happen and its words as they are written.
import { Icon } from "@egg/blocks";
import type { OwnerRequest, RunStatus } from "@egg/schema";
import { useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { post } from "../api.ts";
import { getState, setState, talkTo, useStore } from "../state.ts";
import { Face } from "./Face.tsx";
import { Choices } from "./Choices.tsx";
import { useRunLog } from "./work.ts";
import "./work.css";

/** The row stays one line and scrolls sideways when there is more than fits (the owner asked, 2026-11-30). */
function useSideways() {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    // A mouse wheel turns the row; a trackpad already moves it sideways.
    const wheel = (e: WheelEvent) => { if (Math.abs(e.deltaY) > Math.abs(e.deltaX) && el.scrollWidth > el.clientWidth) { el.scrollLeft += e.deltaY; e.preventDefault(); } };
    const edges = () => { el.dataset.left = String(el.scrollLeft > 2); el.dataset.right = String(el.scrollLeft + el.clientWidth < el.scrollWidth - 2); };
    edges();
    el.addEventListener("wheel", wheel, { passive: false });
    el.addEventListener("scroll", edges, { passive: true });
    const seen = new ResizeObserver(edges);
    seen.observe(el);
    return () => { el.removeEventListener("wheel", wheel); el.removeEventListener("scroll", edges); seen.disconnect(); };
  });
  return ref;
}

const STATE: Partial<Record<RunStatus, string>> = { queued: "Waiting for a place", waiting: "Waiting for you", paused: "Put down", checking: "Landing", done: "Done", failed: "Failed", stopped: "Stopped", "over-budget": "Over budget" };

type Item = ReturnType<typeof useItems>[number];
function useItems() {
  const work = useStore((s) => s.work);
  return Object.entries(work).flatMap(([hatchling, list]) => list.map((w) => ({ ...w, hatchling })));
}
const stateOf = (w: Item) => (w.ended ? (w.status === "done" ? "done" : "ended") : w.status);
/**
 * Opening a piece of work swaps it into the place of the conversation, and closing it swaps the conversation back
 * (the owner, 2026-11-30). Its chip grows into the panel and the panel shrinks back into its chip, while the
 * conversation steps down behind the row, so nothing jumps.
 */
const chip = (id: string | null) => (id ? document.querySelector<HTMLElement>(`.work-chip[data-work="${CSS.escape(id)}"]`) : null);
export function watch(run: string | null): void {
  const was = getState().watching;
  if (was === run) return;
  const change = () => flushSync(() => setState({ watching: run }));
  if (!document.startViewTransition || document.hidden || matchMedia("(prefers-reduced-motion: reduce)").matches) return change();
  // One name at a time: the chip before it opens, then the panel; the panel, then the chip it closes into. The
  // conversation is named only for the swap, so the other transitions of the page leave it alone.
  const thread = () => document.querySelector<HTMLElement>(".chrome-talk > .thread");
  const name = (el: HTMLElement | null | undefined, n: string) => { if (el) el.style.viewTransitionName = n; };
  const from = was ? null : chip(run);
  name(from, "work-open");
  name(thread(), "talk-thread");
  const t = document.startViewTransition(() => {
    name(from, "");
    change();
    if (!run) { name(chip(was), "work-open"); name(thread(), "talk-thread"); }
  });
  void t.finished.finally(() => { name(chip(was), ""); name(thread(), ""); });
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

/** Whether a piece of work is open, in the place of the conversation. */
export const useWorkOpen = () => { const { open, openAsk } = useOpen(); return !!(open || openAsk); };

/** The work open to watch, where the conversation is. */
export function WorkOpen() {
  const { open, openAsk } = useOpen();
  return open ? <WorkPanel w={open} /> : openAsk ? <RequestPanel r={openAsk} /> : null;
}

export function WorkRow() {
  const { items, left, watching, open, openAsk } = useOpen();
  const row = useSideways();
  // The panel goes with its work.
  useEffect(() => { if (watching && !open && !openAsk) setState({ watching: null }); }, [watching, open, openAsk]);
  if (!(items.length > 1 || items.some((w) => w.beside) || open || left.length)) return null;
  return (
    <div className="work-dock">
      <div className="work-row" role="list" aria-label="Work in flight" ref={row}>
        {/* What waits on the owner, the amber chips, comes first, so it is never past the edge (the owner, 2026-12-03). */}
        {[...items.map((w) => {
          const state = stateOf(w);
          // What it does now, in its own few words, or how it waits.
          const doing = w.ended ? null : w.status === "running" || w.status === "checking" ? w.line : STATE[w.status] ?? null;
          return { amber: state === "waiting", el: (
            <button key={w.run} type="button" role="listitem" className="work-chip" data-work={w.run} data-state={state} aria-pressed={watching === w.run} aria-label={`${w.title}: ${doing ?? "Working"}`} onClick={() => watch(watching === w.run ? null : w.run)}>
              {w.hatchling !== "h_first" && <Face id={w.hatchling} size={16} />}
              <Mark state={state} goal={w.goal} />
              <span className="work-title">{w.title}</span>
              {doing && <span className="work-doing">{doing}</span>}
            </button>
          ) };
        }), ...left.map((r) => ({ amber: true, el: (
          <button key={r.id} type="button" role="listitem" className="work-chip" data-work={r.id} data-state={r.status === "waiting" ? "waiting" : "open"} aria-pressed={watching === r.id} aria-label={`${r.title}: ${r.note ?? "Not done"}`} onClick={() => watch(watching === r.id ? null : r.id)}>
            {r.hatchling !== "h_first" && <Face id={r.hatchling} size={16} />}
            <Mark state="open" goal={r.goal} />
            <span className="work-title">{r.title}</span>
            <span className="work-doing">{r.note ?? "Not done"}</span>
          </button>
        ) }))].sort((a, b) => Number(b.amber) - Number(a.amber)).map((c) => c.el)}
      </div>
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
 * Something asked that is not done: what it was, why it is not done, and the ways on. Keep at it makes it a goal,
 * tried another way each time until it is reached; its words can be rewritten first, or one of the ways that come
 * closest picked as the new goal (plan/26-several-at-once.md).
 */
function RequestPanel({ r }: { r: OwnerRequest }) {
  // Its hatchling asked the owner something: the panel is for the answer, which it goes on with.
  const asks = r.status === "waiting" && r.note === "Waiting for you" && !!r.said;
  const [text, setText] = useState(asks ? "" : r.text);
  useEffect(() => setText(asks ? "" : r.text), [r.id, r.text, asks]);
  const keep = (goal: string) => { watch(null); void post(`/api/requests/${r.id}/goal`, { text: goal }).catch(() => undefined); };
  const answer = (words: string) => { watch(null); void post(`/api/requests/${r.id}/answer`, { text: words }).catch(() => undefined); };
  const send = asks ? answer : keep;
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") watch(null); };
    addEventListener("keydown", key);
    return () => removeEventListener("keydown", key);
  }, []);
  return (
    <section className="work-panel" aria-label={r.title} data-state={r.status === "waiting" ? "waiting" : "open"}>
      <header className="work-panel-head">
        <Who id={r.hatchling} />
        <Mark state="open" goal={r.goal} />
        <span className="work-panel-title">{r.title}</span>
        <span className="work-panel-state">{r.note ?? "Not done"}</span>
        <button type="button" className="egg-icon-button" aria-label="Close" onClick={() => watch(null)}><Icon name="x" size={13} /></button>
      </header>
      {r.said && <div className="work-said">{r.said}</div>}
      <textarea className="work-words work-goal-text" aria-label={asks ? "Answer" : "Goal"} placeholder={asks ? "Answer" : undefined} autoFocus={asks} value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && text.trim()) { e.preventDefault(); send(text); } }} />
      {r.options.length > 0 && <div className="work-ask-options work-ways">{r.options.map((o) => <button key={o} type="button" className="egg-button" onClick={() => keep(o)}>{o}</button>)}</div>}
      <div className="work-ask-options">
        {asks
          ? <button type="button" className="egg-button" data-tone="accent" disabled={!text.trim()} onClick={() => answer(text)}><Icon name="corner-down-left" size={13} />Answer</button>
          : <button type="button" className="egg-button" data-tone="accent" disabled={!text.trim()} onClick={() => keep(text)}><Icon name="target" size={13} />Keep at it</button>}
        {!asks && !r.goal && text === r.text && <button type="button" className="egg-button" onClick={() => { watch(null); void post(`/api/requests/${r.id}/again`).catch(() => undefined); }}>Carry on</button>}
        <button type="button" className="egg-button" onClick={() => { watch(null); void post(`/api/requests/${r.id}/drop`).catch(() => undefined); }}>Drop</button>
      </div>
    </section>
  );
}

/** One piece of work, open to watch: what it has done, what it does now, what it has written so far. */
function WorkPanel({ w }: { w: Item }) {
  const log = useRunLog(w.run);
  const words = useRef<HTMLDivElement>(null);
  const state = stateOf(w);
  const live = !w.ended && (w.status === "running" || w.status === "checking");
  useEffect(() => { words.current?.scrollTo({ top: words.current.scrollHeight }); }, [log.text]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") watch(null); };
    addEventListener("keydown", key);
    return () => removeEventListener("keydown", key);
  }, []);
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
      {(steps.length > 0 || (live && log.thinking)) && (
        <ol className="work-steps">
          {steps.map((s, i) => <li key={`${i}-${s}`} data-now={(live && !log.thinking && i === steps.length - 1) || undefined}>{s}</li>)}
          {live && log.thinking && <li data-now>Thinking</li>}
        </ol>
      )}
      {log.text.trim() && <div className="work-words" ref={words}>{log.text.trim()}</div>}
      {w.asking && !w.ended && (
        <div className="work-ask">
          <span className="work-ask-question">{w.asking.question}</span>
          <Choices options={w.asking.options} several={w.asking.several} onAnswer={(picks) => void post("/api/answer", { askId: w.asking!.askId, option: picks }).catch(() => undefined)} />
        </div>
      )}
    </section>
  );
}
