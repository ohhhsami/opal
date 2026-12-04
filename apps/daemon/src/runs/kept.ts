// Work a run wrote is never thrown away because new words stopped it (plan/26-several-at-once.md). A hatchling's own
// run that the owner asked for, stopped by words that do not cancel it, keeps its branch. The next run the owner asks
// of that hatchling begins from it, in its folder, with the data it was waiting to land.
import type { Egg } from "../egg.ts";

const key = (hatchling: string) => `kept:${hatchling}`;

/** Keeps a stopped run's work when it wrote any. True when there was something to keep. */
export async function keepStopped(egg: Egg, hatchling: string, run: string): Promise<boolean> {
  if (!(await egg.gate.keep(run))) return false;
  const before = egg.db.meta(key(hatchling));
  // A kept run nobody took up yet: the newer one began from it only if it took it, so the older is let go.
  if (before && before !== run) await egg.gate.close(before, false).catch(() => undefined);
  egg.db.setMeta(key(hatchling), run);
  return true;
}

/** The run whose kept work this hatchling has waiting, if any. */
export function keptFor(egg: Egg, hatchling: string): string | undefined {
  return egg.db.meta(key(hatchling)) ?? undefined;
}

/** A new run takes the kept work up: the data it was waiting to land moves with it. */
export function takeKept(egg: Egg, hatchling: string, from: string, run: string): void {
  egg.db.run("DELETE FROM meta WHERE key = ? AND value = ?", key(hatchling), from);
  const waiting = egg.db.meta(`landdata:${from}`);
  if (!waiting) return;
  const mine = JSON.parse(egg.db.meta(`landdata:${run}`) ?? "[]") as unknown[];
  egg.db.setMeta(`landdata:${run}`, JSON.stringify([...(JSON.parse(waiting) as unknown[]), ...mine]));
  egg.db.run("DELETE FROM meta WHERE key = ?", `landdata:${from}`);
}

/** What the run that takes kept work up is told. */
export function keptNote(request: string): string {
  return `Your working folder holds what your earlier work on "${request.replace(/\s+/g, " ").slice(0, 300)}" wrote before new words stopped it. It is not in the workspace yet. Build on it: do not start again, and finish it with what is asked now.`;
}
