// Local hatchlings are run by the daemon while the app is open. A hatchling that missed its time runs once
// to catch up, never several missed runs in a row.
import { type Hatchling, nextDue } from "@egg/schema";
import type { Services } from "../services.ts";

const JOBS: Record<string, string> = {
  keeper: "Look after your module now: tidy it, study how it is used, and offer one thing that would make it better.",
  tidier: "Tidy now. Look for duplicates, inconsistent values, fields that are always empty and unused options.",
  analyst: "Study the data and how it is used, and improve one page if it clearly helps.",
  reviewer: "Review growth now.",
  researcher: "Do your research job now.",
  grounder: "Check the facts in your scope now.",
};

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
