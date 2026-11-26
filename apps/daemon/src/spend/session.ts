// Claude reports a session's usage as a running total, and a resumed session carries on from the total it saved.
// The ledger wants what each turn added, so the last total seen for a session is kept and taken from the next.
import type { Db } from "../data/db.ts";
import type { DriveUsage } from "../runs/driver.ts";

export type Counts = { input: number; output: number; cacheRead: number; cacheWrite: number; usd: number | null };
export type Seen = Record<string, Counts>;

const FIELDS = ["input", "output", "cacheRead", "cacheWrite"] as const;
const keyOf = (session: string) => `spent:${session}`;
export const countsOf = (u: Partial<Counts>): Counts => ({ input: u.input ?? 0, output: u.output ?? 0, cacheRead: u.cacheRead ?? 0, cacheWrite: u.cacheWrite ?? 0, usd: typeof u.usd === "number" ? u.usd : null });

/** Whether `now` carries on from `before`: no count went down. `slack` allows for rounding. */
export const carriesOn = (now: Counts, before: Counts, slack = 0): boolean => FIELDS.every((f) => now[f] + slack >= before[f]);

/** What `now` added to `before`. */
export function minus(now: Counts, before: Counts): Counts {
  const out = { ...now };
  for (const f of FIELDS) out[f] = Math.max(0, now[f] - before[f]);
  out.usd = now.usd !== null && before.usd !== null ? Math.max(0, now.usd - before.usd) : now.usd;
  return out;
}

export function readSeen(db: Db, session: string): Seen {
  try { return JSON.parse(db.meta(keyOf(session)) ?? "{}") as Seen; } catch { return {}; }
}
export const writeSeen = (db: Db, session: string, seen: Seen): void => db.setMeta(keyOf(session), JSON.stringify(seen));
export const forgetSeen = (db: Db, session: string): void => { db.run("DELETE FROM meta WHERE key = ?", keyOf(session)); };

/** A session's running totals, turned into what this turn used. A total that went down started again from nothing. */
export function turnUsage(db: Db, session: string, totals: DriveUsage[]): DriveUsage[] {
  const seen = readSeen(db, session);
  const out = totals.map((u) => {
    const now = countsOf(u);
    const before = seen[u.model ?? ""];
    seen[u.model ?? ""] = now;
    return { ...u, ...(before && carriesOn(now, before) ? minus(now, before) : now) };
  });
  writeSeen(db, session, seen);
  return out;
}
