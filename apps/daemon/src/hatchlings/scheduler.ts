// Local hatchlings are run by the daemon while the app is open. A hatchling that missed its time runs once
// to catch up, never several missed runs in a row.
import { type EggRecord, type Hatchling, nextDue } from "@egg/schema";
import type { Services } from "../services.ts";

const JOBS: Record<string, string> = {
  keeper: "Look after your module now: tidy it, study how it is used, and offer one thing that would make it better.",
  tidier: "Tidy now. Look for duplicates, inconsistent values, fields that are always empty and unused options.",
  analyst: "Study the data and how it is used, and improve one page if it clearly helps.",
  reviewer: "Review growth now.",
  researcher: "Do your research job now.",
  grounder: "Check the facts in your scope now.",
};

/** A records watch waits this long after the last change, and runs at most this often. */
export const WATCH_SETTLE_MS = 3 * 60_000;
export const WATCH_GAP_MS = 60 * 60_000;

export class Scheduler {
  private timer: NodeJS.Timeout | null = null;
  private s: Services;
  constructor(services: Services) { this.s = services; }

  start(): void {
    this.timer = setInterval(() => void this.tick().catch(() => undefined), 30_000);
    this.timer.unref();
    setTimeout(() => void this.tick().catch(() => undefined), 3_000).unref();
  }
  stop(): void { if (this.timer) clearInterval(this.timer); }

  private last(h: Hatchling): Date {
    const at = this.s.egg.db.meta(`lastrun:${h.id}`);
    return at ? new Date(at) : new Date();
  }

  /** Collections changed, by hatchling, and when: what the records watches have seen since their last run. */
  private changed = new Map<string, { at: number; collections: Set<string> }>();

  /** Records changed. Each hatchling watching one of those collections notes it, unless it made the change itself. */
  noteData(actor: string, upserts: EggRecord[]): void {
    const touched = new Set(upserts.map((r) => r.collection));
    for (const h of Object.values(this.s.egg.definition.hatchlings)) {
      if (h.id === actor || h.runs !== "local") continue;
      const seen = (h.watch ?? []).flatMap((w) => (w.kind === "records" ? w.collections : [])).filter((c) => touched.has(c));
      if (!seen.length) continue;
      const entry = this.changed.get(h.id) ?? { at: 0, collections: new Set<string>() };
      entry.at = Date.now();
      for (const c of seen) entry.collections.add(c);
      this.changed.set(h.id, entry);
    }
  }

  /** Hatchlings whose watched records have settled, and whose last watch run is long enough ago. */
  private watchDue(now: number): { h: Hatchling; collections: string[] }[] {
    const due: { h: Hatchling; collections: string[] }[] = [];
    for (const [id, entry] of this.changed) {
      const h = this.s.egg.definition.hatchlings[id];
      if (!h) { this.changed.delete(id); continue; }
      const last = Number(this.s.egg.db.meta(`watchrun:${id}`) ?? 0);
      // A run going now waits: the change stays noted for the next tick.
      if (now - entry.at < WATCH_SETTLE_MS || now - last < WATCH_GAP_MS || this.s.runs.running(id).length) continue;
      this.changed.delete(id);
      this.s.egg.db.setMeta(`watchrun:${id}`, String(now));
      due.push({ h, collections: [...entry.collections] });
    }
    return due;
  }

  register(h: Hatchling): void {
    if (!this.s.egg.db.meta(`lastrun:${h.id}`)) this.s.egg.db.setMeta(`lastrun:${h.id}`, new Date().toISOString());
  }

  async tick(now = new Date()): Promise<string[]> {
    const started: string[] = [];
    for (const h of Object.values(this.s.egg.definition.hatchlings)) {
      this.register(h);
      const due = nextDue(h.schedule, this.last(h));
      if (!due || due > now) continue;
      this.s.egg.db.setMeta(`lastrun:${h.id}`, now.toISOString());
      started.push(h.id);
      if (h.runs === "cloud+local") void this.s.cloud.pull(h).catch(() => undefined); // the cloud half keeps its own schedule
      else void this.run(h, "schedule");
    }
    for (const { h, collections } of this.watchDue(now.getTime())) {
      started.push(h.id);
      const names = collections.map((c) => this.s.egg.definition.collections[c]?.name ?? c).join(", ");
      void this.s.runs.start({ hatchling: h.id, request: `${names} changed. Look at what is new, tidy it, and offer something only if it clearly helps. Nothing to do: say so in one sentence.`, origin: "schedule", extra: this.s.growth.usageNotes() });
    }
    if (now.getTime() - Number(this.s.egg.db.meta("cloud:pulled") ?? 0) > 60_000) {
      this.s.egg.db.setMeta("cloud:pulled", String(now.getTime()));
      void this.s.cloud.pullAll().catch(() => undefined);
    }
    if (now.getTime() - Number(this.s.egg.db.meta("growth:reviewed") ?? 0) > 24 * 3600_000) void this.s.growth.reviewAll("daily").catch(() => undefined);
    return started;
  }

  run(h: Hatchling, origin: "schedule" | "action"): Promise<unknown> {
    if (h.kind === "reviewer") return this.s.growth.reviewAll("scheduled");
    const extra = h.kind === "analyst" || h.kind === "keeper" ? this.s.growth.usageNotes() : undefined;
    return this.s.runs.start({ hatchling: h.id, request: JOBS[h.kind] ?? h.job, origin, extra });
  }

  /** After a build: hatchlings scheduled "after-build" run, and growth is reviewed. */
  afterBuild(): void {
    for (const h of Object.values(this.s.egg.definition.hatchlings)) if (h.schedule === "after-build" && h.kind !== "reviewer") void this.run(h, "schedule");
    void this.s.growth.reviewAll("after-build").catch(() => undefined);
  }
}
