// The work a hatchling has in flight, as the daemon tells it whole each time (plan/26-several-at-once.md).
// Work that has just ended stays a moment, showing how it ended, so it is seen to finish rather than vanish.
// Each run's steps and words are kept here as they happen, so any piece of work can be watched, beside or not.
import type { RunEvent, WorkItem } from "@egg/schema";
import { useSyncExternalStore } from "react";
import { get } from "../api.ts";
import { getState, setState } from "../state.ts";

/** How long finished work stays in the row. */
const LINGER_MS = 2600;
/** How long a run's log is kept once its chip has gone, for a panel still open on it. */
const KEEP_MS = 60_000;

export function workChanged(hatchling: string, now: WorkItem[]): void {
  const was = getState().work[hatchling] ?? [];
  const live = new Set(now.map((w) => w.run));
  const at = Date.now();
  // What has gone from the list ended. It keeps the last state it was told, and the time it went.
  const gone = was.filter((w) => !live.has(w.run)).map((w) => (w.ended ? w : { ...w, ended: at, status: w.status === "running" || w.status === "checking" ? "done" as const : w.status }));
  setState((s) => ({ work: { ...s.work, [hatchling]: [...now, ...gone] } }));
  if (gone.some((w) => w.ended === at)) setTimeout(() => sweep(hatchling), LINGER_MS + 50);
  for (const w of gone) if (w.ended === at) setTimeout(() => { if (getState().watching !== w.run) logs.delete(w.run); }, KEEP_MS);
}

function sweep(hatchling: string): void {
  const cut = Date.now() - LINGER_MS;
  setState((s) => ({ work: { ...s.work, [hatchling]: (s.work[hatchling] ?? []).filter((w) => !w.ended || w.ended > cut || s.watching === w.run) } }));
}

/** What one run has done so far: the steps it took, its words as written, and whether it is thinking now. */
export type RunLog = { steps: string[]; text: string; thinking: boolean; activity?: string };
const EMPTY: RunLog = { steps: [], text: "", thinking: false };
const logs = new Map<string, RunLog>();
const listeners = new Set<() => void>();
let queued = false;
// Words arrive many times a second: the panel is told at most once a frame.
const tell = () => {
  if (queued) return;
  queued = true;
  const notify = () => { queued = false; for (const fn of listeners) fn(); };
  // The separate AI window can be visible while the main page's animation frames are suspended.
  if (typeof document !== "undefined" && document.hidden) setTimeout(notify, 100);
  else requestAnimationFrame(notify);
};

/** Every run event passes through here. */
export function noteRun(run: string, e: RunEvent): void {
  // A step that has ended leaves it thinking about what came back, until its next step or words.
  if (e.type !== "tool_start" && e.type !== "tool_use" && e.type !== "text_delta" && e.type !== "thinking_delta" && e.type !== "tool_result") return;
  const was = logs.get(run) ?? EMPTY;
  const next: RunLog = e.type === "tool_start" ? { ...was, activity: e.hint?.progress || (/write|edit|patch/i.test(e.name) ? "Preparing edits" : "Preparing a tool call"), thinking: false }
    : e.type === "tool_use" ? { ...was, activity: e.label, steps: was.steps.at(-1) === e.label ? was.steps : [...was.steps, e.label].slice(-8), thinking: false }
    : e.type === "text_delta" ? { ...was, activity: "Writing a reply", text: (was.text + e.text).slice(-1500), thinking: false }
    : was.thinking ? was : { ...was, activity: "Thinking", thinking: true };
  if (next === was || (e.type === "tool_start" && next.activity === was.activity)) return;
  logs.set(run, next);
  tell();
}

export const watchRunLogs = (fn: () => void) => { listeners.add(fn); return () => { listeners.delete(fn); }; };
export const readRunLog = (run: string): RunLog => logs.get(run) ?? EMPTY;

/** Restore earlier steps when a panel opens on work that is already in flight. */
export function loadRunLog(run: string): void {
  if (logs.has(run)) return;
  logs.set(run, EMPTY);
  void get<RunLog>(`/api/runs/${run}/log`).then(history => {
    const now = logs.get(run);
    if (!now) return;
    logs.set(run, {
      steps: now.steps.length ? now.steps : history.steps,
      text: now.text || history.text,
      thinking: now === EMPTY ? history.thinking : now.thinking,
      activity: now.activity,
    });
    tell();
  }).catch(() => undefined);
}

export function useRunLog(run: string | null): RunLog {
  const log = useSyncExternalStore(watchRunLogs, () => run ? readRunLog(run) : EMPTY);
  if (run) loadRunLog(run);
  return log;
}
