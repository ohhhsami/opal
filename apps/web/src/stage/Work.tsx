// The row above the line: every piece of work in flight, each with its short name and how it is going
// (plan/26-several-at-once.md). Shown once more than one thing is going on, so work beside is never invisible.
import { Icon } from "@egg/blocks";
import type { RunStatus } from "@egg/schema";
import { go, useStore } from "../state.ts";
import { Face } from "./Face.tsx";
import "./work.css";

/** At most this many, so the row stays one line (E18). */
const MAX = 5;

const STATE: Partial<Record<RunStatus, string>> = { queued: "Waiting for a place", waiting: "Waiting for you", paused: "Put down", checking: "Landing", done: "Done", failed: "Failed", stopped: "Stopped", "over-budget": "Over budget" };

export function WorkRow() {
  const work = useStore((s) => s.work);
  const items = Object.entries(work).flatMap(([hatchling, list]) => list.map((w) => ({ ...w, hatchling })));
  if (!(items.length > 1 || items.some((w) => w.beside))) return null;
  return (
    <div className="work-row" role="list" aria-label="Work in flight">
      {items.slice(0, MAX).map((w) => {
        const state = w.ended ? (w.status === "done" ? "done" : "ended") : w.status;
        const tip = !w.ended && (w.status === "running" || w.status === "checking") && w.line ? w.line : STATE[w.status] ?? "Working";
        return (
          <button key={w.run} type="button" role="listitem" className="work-chip" data-state={state} data-tip={tip} aria-label={`${w.title}: ${tip}`} onClick={() => go({ chat: true })}>
            {w.hatchling !== "h_first" && <Face id={w.hatchling} size={16} />}
            <span className="work-mark" aria-hidden>{state === "done" ? <Icon name="check" size={11} /> : state === "ended" ? <Icon name="x" size={11} /> : null}</span>
            <span className="work-title">{w.title}</span>
          </button>
        );
      })}
      {items.length > MAX && <span className="work-more">+{items.length - MAX}</span>}
    </div>
  );
}
