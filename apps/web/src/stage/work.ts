// The work a hatchling has in flight, as the daemon tells it whole each time (plan/26-several-at-once.md).
// Work that has just ended stays a moment, showing how it ended, so it is seen to finish rather than vanish.
import type { WorkItem } from "@egg/schema";
import { getState, setState } from "../state.ts";

/** How long finished work stays in the row. */
const LINGER_MS = 2600;

export function workChanged(hatchling: string, now: WorkItem[]): void {
  const was = getState().work[hatchling] ?? [];
  const live = new Set(now.map((w) => w.run));
  const at = Date.now();
  // What has gone from the list ended. It keeps the last state it was told, and the time it went.
  const gone = was.filter((w) => !live.has(w.run)).map((w) => (w.ended ? w : { ...w, ended: at, status: w.status === "running" || w.status === "checking" ? "done" as const : w.status }));
  setState((s) => ({ work: { ...s.work, [hatchling]: [...now, ...gone] } }));
  if (gone.some((w) => w.ended === at)) setTimeout(() => sweep(hatchling), LINGER_MS + 50);
}

function sweep(hatchling: string): void {
  const cut = Date.now() - LINGER_MS;
  setState((s) => ({ work: { ...s.work, [hatchling]: (s.work[hatchling] ?? []).filter((w) => !w.ended || w.ended > cut) } }));
}
