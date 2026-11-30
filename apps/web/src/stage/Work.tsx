// The row above the line: every piece of work in flight, each with its short name, how it is going and what it is
// doing now (plan/26-several-at-once.md). Shown once more than one thing is going on, so work beside is never
// invisible. Pressing a chip opens that work to watch: its steps as they happen and its words as they are written.
import { Icon } from "@egg/blocks";
import type { OwnerRequest, RunStatus } from "@egg/schema";
import { useEffect, useRef } from "react";
import { post } from "../api.ts";
import { setState, useStore } from "../state.ts";
import { Face } from "./Face.tsx";
import { useRunLog } from "./work.ts";
import "./work.css";

/** At most this many, so the row stays one line (E18). */
const MAX = 5;

const STATE: Partial<Record<RunStatus, string>> = { queued: "Waiting for a place", waiting: "Waiting for you", paused: "Put down", checking: "Landing", done: "Done", failed: "Failed", stopped: "Stopped", "over-budget": "Over budget" };

type Item = ReturnType<typeof useItems>[number];
function useItems() {
  const work = useStore((s) => s.work);
  return Object.entries(work).flatMap(([hatchling, list]) => list.map((w) => ({ ...w, hatchling })));
}
const stateOf = (w: Item) => (w.ended ? (w.status === "done" ? "done" : "ended") : w.status);
const watch = (run: string | null) => setState({ watching: run });

export function WorkRow() {
  const items = useItems();
  const watching = useStore((s) => s.watching);
  const requests = useStore((s) => s.requests);
  // What was asked and is not done stays in view until it is done or dropped, whether or not anything works on it.
  const left = requests.filter((r) => r.status !== "working" || !items.some((w) => w.run === r.run));
  const open = items.find((w) => w.run === watching);
  const openAsk = left.find((r) => r.id === watching);
  // The panel goes with its work.
  useEffect(() => { if (watching && !open && !openAsk) watch(null); }, [watching, open, openAsk]);
  if (!(items.length > 1 || items.some((w) => w.beside) || open || left.length)) return null;
  return (
    <div className="work-dock">
      {open && <WorkPanel w={open} />}
      {openAsk && <RequestPanel r={openAsk} />}
      <div className="work-row" role="list" aria-label="Work in flight">
        {items.slice(0, MAX).map((w) => {
          const state = stateOf(w);
          // What it does now, in its own few words, or how it waits.
          const doing = w.ended ? null : w.status === "running" || w.status === "checking" ? w.line : STATE[w.status] ?? null;
          return (
            <button key={w.run} type="button" role="listitem" className="work-chip" data-state={state} aria-pressed={watching === w.run} aria-label={`${w.title}: ${doing ?? "Working"}`} onClick={() => watch(watching === w.run ? null : w.run)}>
              {w.hatchling !== "h_first" && <Face id={w.hatchling} size={16} />}
              <span className="work-mark" aria-hidden>{state === "done" ? <Icon name="check" size={11} /> : state === "ended" ? <Icon name="x" size={11} /> : null}</span>
              <span className="work-title">{w.title}</span>
              {doing && <span className="work-doing">{doing}</span>}
            </button>
          );
        })}
        {left.slice(0, Math.max(0, MAX - items.length)).map((r) => (
          <button key={r.id} type="button" role="listitem" className="work-chip" data-state={r.status === "waiting" ? "waiting" : "open"} aria-pressed={watching === r.id} aria-label={`${r.title}: ${r.note ?? "Not done"}`} onClick={() => watch(watching === r.id ? null : r.id)}>
            {r.hatchling !== "h_first" && <Face id={r.hatchling} size={16} />}
            <span className="work-mark" aria-hidden />
            <span className="work-title">{r.title}</span>
            <span className="work-doing">{r.note ?? "Not done"}</span>
          </button>
        ))}
        {items.length + left.length > MAX && <span className="work-more">+{items.length + left.length - MAX}</span>}
      </div>
    </div>
  );
}

/** Something asked that is not done: what it was, why it is not done, and the two ways on. */
function RequestPanel({ r }: { r: OwnerRequest }) {
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") watch(null); };
    addEventListener("keydown", key);
    return () => removeEventListener("keydown", key);
  }, []);
  return (
    <section className="work-panel" aria-label={r.title} data-state={r.status === "waiting" ? "waiting" : "open"}>
      <header className="work-panel-head">
        <span className="work-mark" aria-hidden />
        <span className="work-panel-title">{r.title}</span>
        <span className="work-panel-state">{r.note ?? "Not done"}</span>
        <button type="button" className="egg-icon-button" aria-label="Close" onClick={() => watch(null)}><Icon name="x" size={13} /></button>
      </header>
      <div className="work-words">{r.text.length > 320 ? `${r.text.slice(0, 320)} …` : r.text}</div>
      <div className="work-ask-options">
        <button type="button" className="egg-button" data-tone="accent" onClick={() => { watch(null); void post(`/api/requests/${r.id}/again`).catch(() => undefined); }}>Carry on</button>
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
        <span className="work-mark" aria-hidden>{state === "done" ? <Icon name="check" size={11} /> : state === "ended" ? <Icon name="x" size={11} /> : null}</span>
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
          <span className="work-ask-options">{w.asking.options.map((o) => <button key={o} type="button" className="egg-button" onClick={() => void post("/api/answer", { askId: w.asking!.askId, option: o }).catch(() => undefined)}>{o}</button>)}</span>
        </div>
      )}
    </section>
  );
}
