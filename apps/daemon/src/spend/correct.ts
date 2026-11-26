// Once per egg: the ledger rows written before running totals were told apart from turns. Each turn of a resumed
// session was written with the whole session's usage so far, so earlier turns were counted again and again.
// Each run's figures are put back to what that turn added, and the last total seen is kept for the next turn.
import type { Db } from "../data/db.ts";
import { carriesOn, countsOf, minus, writeSeen, type Counts, type Seen } from "./session.ts";

const DONE = "spend:turns-apart";

type Row = { id: number; run: string; session: string; model: string | null; module: string | null; input: number; output: number; cache_read: number; cache_write: number; usd: number | null };
/** One use as the runner wrote it: one row, or several when it was shared between modules. */
type Entry = { run: string; session: string; model: string; modules: Set<string>; rows: Row[] };

function entries(rows: Row[]): Entry[] {
  const out: Entry[] = [];
  for (const r of rows) {
    const last = out.at(-1);
    const module = r.module ?? "";
    if (last && last.run === r.run && last.model === (r.model ?? "") && !last.modules.has(module)) { last.modules.add(module); last.rows.push(r); continue; }
    out.push({ run: r.run, session: r.session, model: r.model ?? "", modules: new Set([module]), rows: [r] });
  }
  return out;
}

const sum = (rows: Row[]): Counts => {
  const usd = rows.every((r) => r.usd !== null) ? rows.reduce((n, r) => n + r.usd!, 0) : null;
  return { input: rows.reduce((n, r) => n + r.input, 0), output: rows.reduce((n, r) => n + r.output, 0), cacheRead: rows.reduce((n, r) => n + r.cache_read, 0), cacheWrite: rows.reduce((n, r) => n + r.cache_write, 0), usd };
};

export function correctRunningTotals(db: Db): void {
  if (db.meta(DONE)) return;
  db.transaction(() => {
    const rows = db.all<Row>(
      `SELECT s.id, s.run, r.session, s.model, s.module, s.input, s.output, s.cache_read, s.cache_write, s.usd FROM spend s JOIN runs r ON r.id = s.run
       WHERE r.session IS NOT NULL AND s.kind IN ('think', 'build', 'routine', 'review') ORDER BY s.id`,
    );
    const seen = new Map<string, Seen>();
    for (const e of entries(rows)) {
      const now = sum(e.rows);
      const bySession = seen.get(e.session) ?? {};
      seen.set(e.session, bySession);
      const before = bySession[e.model];
      // A figure smaller than the last total is a turn cut short, counted on its own: it stays as it is.
      if (before && !carriesOn(now, before, 2 * e.rows.length)) continue;
      bySession[e.model] = now;
      if (!before) continue;
      const added = minus(now, before);
      const k = e.rows.length;
      for (const r of e.rows) {
        db.run("UPDATE spend SET input = ?, output = ?, cache_read = ?, cache_write = ?, usd = ? WHERE id = ?",
          Math.round(added.input / k), Math.round(added.output / k), Math.round(added.cacheRead / k), Math.round(added.cacheWrite / k), added.usd === null ? r.usd : added.usd / k, r.id);
      }
    }
    for (const [session, totals] of seen) writeSeen(db, session, Object.fromEntries(Object.entries(totals).map(([m, c]) => [m, countsOf(c)])));
    db.setMeta(DONE, new Date().toISOString());
  });
}
