// The ledger: every use of a model, with who used it, for which module, on what, and what it cost.
// Runs, the voice, the drawer, the judge and the cloud halves all write here. The app reads one report.
import { emptySum, type SpendBilling, type SpendKind, type SpendPeriod, type SpendReport, type SpendSplit, type SpendSum } from "@egg/schema";
import type { Db } from "../data/db.ts";
import { correctRunningTotals } from "./correct.ts";
import { priceOf, type Tokens } from "./prices.ts";

export type SpendEntry = Partial<Tokens> & {
  kind: SpendKind;
  billed: SpendBilling;
  hatchling?: string | null;
  module?: string | null;
  run?: string | null;
  model?: string | null;
  seconds?: number;
  /** What the provider said it cost. Left out, the list price of the model stands in. */
  usd?: number | null;
  /** One row per key: writing it again replaces the row. For totals that arrive whole, not as steps. */
  key?: string;
  at?: Date;
};

type Row = { at: string; kind: SpendKind; hatchling: string | null; module: string | null; model: string | null; billed: SpendBilling; input: number; output: number; cache_read: number; cache_write: number; seconds: number; usd: number | null };

const DAY = 86_400_000;
const whole = (n: unknown) => Math.max(0, Math.round(Number(n) || 0));

/** Where a period starts, in the user's own time, and the buckets it is shown in. */
function span(period: SpendPeriod, now: Date): { starts: Date[]; step: "hour" | "day" } {
  const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  if (period === "day") return { step: "hour", starts: Array.from({ length: 24 }, (_, h) => new Date(midnight.getFullYear(), midnight.getMonth(), midnight.getDate(), h)) };
  const days = period === "week" ? 7 : 30;
  return { step: "day", starts: Array.from({ length: days }, (_, i) => new Date(midnight.getFullYear(), midnight.getMonth(), midnight.getDate() - (days - 1 - i))) };
}

function add(sum: SpendSum, r: Row): void {
  const tokens = r.input + r.output + r.cache_write;
  sum.tokens += tokens;
  sum.cached += r.cache_read;
  sum.seconds += r.seconds;
  if (r.usd === null) sum.unpriced += tokens;
  else if (r.billed === "key") sum.paid += r.usd;
  else sum.plan += r.usd;
}

const worth = (s: SpendSum) => s.paid + s.plan;
const most = <T extends SpendSum>(rows: T[]): T[] => rows.sort((a, b) => worth(b) - worth(a) || b.tokens - a.tokens || b.seconds - a.seconds);

export class Spend {
  private db: Db;
  constructor(db: Db) { this.db = db; correctRunningTotals(db); }

  add(e: SpendEntry): void {
    const t: Tokens = { input: whole(e.input), output: whole(e.output), cacheRead: whole(e.cacheRead), cacheWrite: whole(e.cacheWrite) };
    const seconds = Math.max(0, Number(e.seconds) || 0);
    if (!t.input && !t.output && !t.cacheRead && !t.cacheWrite && !seconds && !e.usd) return;
    const usd = typeof e.usd === "number" && Number.isFinite(e.usd) ? Math.max(0, e.usd) : seconds && !t.input && !t.output ? null : priceOf(e.model, t);
    this.db.run(
      `INSERT INTO spend (key, at, kind, hatchling, module, run, model, billed, input, output, cache_read, cache_write, seconds, usd) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(key) DO UPDATE SET at = excluded.at, billed = excluded.billed, input = excluded.input, output = excluded.output, cache_read = excluded.cache_read, cache_write = excluded.cache_write, seconds = excluded.seconds, usd = excluded.usd`,
      e.key ?? null, (e.at ?? new Date()).toISOString(), e.kind, e.hatchling ?? null, e.module ?? null, e.run ?? null, e.model ?? null, e.billed, t.input, t.output, t.cacheRead, t.cacheWrite, seconds, usd,
    );
  }

  /** The model a hatchling last thought with: in its latest run, the one that wrote the most. Null before any run. */
  thinker(): string | null {
    return this.db.get<{ model: string }>(
      `SELECT model FROM spend WHERE model IS NOT NULL AND run = (SELECT run FROM spend WHERE run IS NOT NULL AND kind IN ('think', 'build', 'routine', 'review') ORDER BY id DESC LIMIT 1)
       GROUP BY model ORDER BY SUM(output) DESC LIMIT 1`,
    )?.model ?? null;
  }

  /** One use shared evenly between several modules, or given whole to one, or to none. */
  share(e: SpendEntry, modules: string[]): void {
    if (modules.length < 2) return this.add({ ...e, module: modules[0] ?? e.module ?? null });
    const part = (n?: number | null) => (typeof n === "number" ? n / modules.length : n);
    for (const module of modules) this.add({ ...e, module, input: part(e.input)!, output: part(e.output)!, cacheRead: part(e.cacheRead)!, cacheWrite: part(e.cacheWrite)!, seconds: part(e.seconds)!, usd: part(e.usd) });
  }

  report(period: SpendPeriod, now = new Date()): SpendReport {
    const { starts, step } = span(period, now);
    const rows = this.db.all<Row>("SELECT at, kind, hatchling, module, model, billed, input, output, cache_read, cache_write, seconds, usd FROM spend WHERE at >= ? ORDER BY at", starts[0]!.toISOString());
    const total = emptySum();
    type Maps = Record<SpendSplit, Map<string | null, SpendSum>>;
    const maps = (): Maps => ({ hatchlings: new Map(), modules: new Map(), kinds: new Map(), models: new Map() });
    const buckets = starts.map((s) => ({ at: s.toISOString(), ...emptySum(), by: maps() }));
    const by = maps();
    const into = (map: Map<string | null, SpendSum>, id: string | null, r: Row) => { const sum = map.get(id) ?? emptySum(); map.set(id, sum); add(sum, r); };
    for (const r of rows) {
      const at = new Date(r.at);
      // Counted from local midnight, so a day that is an hour short or long still lands in its own bucket.
      const i = step === "hour" ? at.getHours() : Math.round((new Date(at.getFullYear(), at.getMonth(), at.getDate()).getTime() - starts[0]!.getTime()) / DAY);
      if (at > now || !buckets[i]) continue;
      add(total, r);
      add(buckets[i], r);
      for (const m of [by, buckets[i].by]) {
        into(m.hatchlings, r.hatchling, r);
        into(m.modules, r.module, r);
        into(m.kinds, r.kind, r);
        into(m.models, r.model || null, r);
      }
    }
    const list = (map: Map<string | null, SpendSum>) => most([...map].map(([id, sum]) => ({ id, ...sum })));
    const parted = buckets.map(({ by: b, ...sum }) => ({ ...sum, parts: { hatchlings: list(b.hatchlings), modules: list(b.modules), kinds: list(b.kinds), models: list(b.models) } }));
    return { period, total, buckets: parted, hatchlings: list(by.hatchlings), modules: list(by.modules), kinds: list(by.kinds) as SpendReport["kinds"], models: list(by.models) };
  }
}
