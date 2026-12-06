// Routines are started by the daemon while the app is open: at their times, when their records change, after a
// build, or when the owner asks. A routine that missed its time runs once to catch up, never several in a row.
// A hatchling with a cloud half keeps its clock there; the daemon still starts its records and build routines.
import { type EggRecord, type Hatchling, LEGACY_ROUTINE, nextDue, type Routine, routinesOf, routineTask } from "@egg/schema";
import type { Services } from "../services.ts";

/** A records trigger waits this long after the last change, and starts its routine at most this often. */
export const WATCH_SETTLE_MS = 3 * 60_000;
export const WATCH_GAP_MS = 60 * 60_000;

/** Where a routine's last start is kept. The routine made from an old file keeps the hatchling's own key. */
const lastKey = (h: string, r: string) => (r === LEGACY_ROUTINE ? `lastrun:${h}` : `lastrun:${h}:${r}`);
const watchKey = (h: string, r: string) => (r === LEGACY_ROUTINE ? `watchrun:${h}` : `watchrun:${h}:${r}`);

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

  /** When this routine last started. Unknown means now: a new routine waits for its first time. */
  last(h: string, r: string): Date {
    const at = this.s.egg.db.meta(lastKey(h, r));
    return at ? new Date(at) : new Date();
  }

  /** When this routine next starts on its clock. null when no time starts it, or it is paused. */
  next(h: Hatchling, r: Routine, includePaused = false): Date | null {
    if (r.paused && !includePaused) return null;
    const last = this.last(h.id, r.id);
    const due = r.when.flatMap((t) => (t.kind === "time" ? [nextDue(t.every, last)] : [])).filter((d): d is Date => !!d);
    return due.length ? new Date(Math.min(...due.map((d) => d.getTime()))) : null;
  }

  /** Collections changed, by hatchling and routine, and when: what the records triggers have seen since their last start. */
  private changed = new Map<string, { h: string; r: string; at: number; collections: Set<string> }>();

  /** Records changed. Each routine watching one of those collections notes it, unless its hatchling made the change. */
  noteData(actor: string, upserts: EggRecord[]): void {
    const touched = new Set(upserts.map((r) => r.collection));
    for (const h of Object.values(this.s.egg.definition.hatchlings)) {
      if (h.id === actor) continue;
      for (const r of routinesOf(h)) {
        if (r.paused) continue;
        const seen = r.when.flatMap((t) => (t.kind === "records" ? t.collections : [])).filter((c) => touched.has(c));
        if (!seen.length) continue;
        const key = `${h.id}/${r.id}`;
        const entry = this.changed.get(key) ?? { h: h.id, r: r.id, at: 0, collections: new Set<string>() };
        entry.at = Date.now();
        for (const c of seen) entry.collections.add(c);
        this.changed.set(key, entry);
      }
    }
  }

  /** Routines whose watched records have settled, and whose last records start is long enough ago. */
  private watchDue(now: number): { h: Hatchling; r: Routine; collections: string[] }[] {
    const due: { h: Hatchling; r: Routine; collections: string[] }[] = [];
    for (const [key, entry] of this.changed) {
      const h = this.s.egg.definition.hatchlings[entry.h];
      const r = h && routinesOf(h).find((x) => x.id === entry.r);
      if (!h || !r) { this.changed.delete(key); continue; }
      const last = Number(this.s.egg.db.meta(watchKey(h.id, r.id)) ?? 0);
      // A run going now waits: the change stays noted for the next tick.
      if (now - entry.at < WATCH_SETTLE_MS || now - last < WATCH_GAP_MS || this.s.runs.running(h.id).length) continue;
      this.changed.delete(key);
      this.s.egg.db.setMeta(watchKey(h.id, r.id), String(now));
      due.push({ h, r, collections: [...entry.collections] });
    }
    return due;
  }

  /** Notes a hatchling's routines, so each new one waits for its first time instead of running at once. */
  register(h: Hatchling): void {
    const now = new Date().toISOString();
    for (const r of routinesOf(h)) if (!this.s.egg.db.meta(lastKey(h.id, r.id))) this.s.egg.db.setMeta(lastKey(h.id, r.id), now);
  }

  async tick(now = new Date()): Promise<string[]> {
    const started: string[] = [];
    // One hatchling whose routines cannot be read, or one step that fails, does not stop the rest of the tick.
    const each = (step: () => void) => { try { step(); } catch { /* the next tick tries again */ } };
    each(() => this.s.resumeInterrupted());
    for (const h of Object.values(this.s.egg.definition.hatchlings)) each(() => {
      this.register(h);
      for (const r of routinesOf(h)) {
        const due = this.next(h, r, true);
        if (!due || due > now) continue;
        if (h.runs === "cloud+local") {
          // The cloud half keeps its own clock. This only notes the time passed and fetches what it made.
          this.s.egg.db.setMeta(lastKey(h.id, r.id), now.toISOString());
          void this.s.cloud.pull(h).catch(() => undefined);
          continue;
        }
        if (r.paused) {
          this.s.egg.db.transaction(() => {
            const id = this.s.steps.queue({ hatchling: h.id, origin: "schedule", request: routineTask(r), due: due.toISOString(), zone: Intl.DateTimeFormat().resolvedOptions().timeZone },
              undefined, undefined, "due:" + h.id + ":" + r.id + ":" + due.toISOString());
            this.s.egg.db.run("UPDATE work_steps SET state='skipped',result='Paused' WHERE id=? AND state='queued'", id);
            this.s.egg.db.setMeta(lastKey(h.id,r.id), due.toISOString());
          });
          continue;
        }
        if (h.kind === "reviewer" && r.id === LEGACY_ROUTINE) {
          if (this.s.runs.running(h.id).length) continue;
          this.s.egg.db.setMeta(lastKey(h.id,r.id), now.toISOString());
          void this.fire(h,r,"schedule").catch(() => undefined);
        } else {
          const occurrence = "due:" + h.id + ":" + r.id + ":" + due.toISOString();
          this.s.egg.db.transaction(() => {
            this.s.steps.queue({ hatchling: h.id, origin: "schedule", due: due.toISOString(), zone: Intl.DateTimeFormat().resolvedOptions().timeZone, request: routineTask(r),
              extra: h.kind === "analyst" || h.kind === "keeper" ? this.s.growth.usageNotes() : undefined }, undefined, undefined, occurrence);
            this.s.egg.db.setMeta(lastKey(h.id,r.id), due.toISOString());
          });
          if (this.s.runs.running(h.id).length) continue;
          void this.s.steps.dispatch(occurrence);
        }
        started.push(`${h.id}/${r.id}`);
      }
    });
    let watched: ReturnType<Scheduler["watchDue"]> = [];
    each(() => { watched = this.watchDue(now.getTime()); });
    for (const { h, r, collections } of watched) {
      started.push(`${h.id}/${r.id}`);
      const names = collections.map((c) => this.s.egg.definition.collections[c]?.name ?? c).join(", ");
      // A computer in the cloud that cannot be reached now is no reason to stop: the routine has its next time.
      void this.fire(h, r, "schedule", `${names} changed. Look at what is new first. Nothing to do: say so in one sentence.`).catch(() => undefined);
    }
    if (now.getTime() - Number(this.s.egg.db.meta("cloud:pulled") ?? 0) > 60_000) {
      this.s.egg.db.setMeta("cloud:pulled", String(now.getTime()));
      void this.s.cloud.pullAll().catch(() => undefined);
    }
    // Once a day Opal looks at whether a page has earned a pin on the rail.
    each(() => { if (this.s.pins.due(now)) { started.push("h_first/pins"); void this.s.pins.look(now).catch(() => undefined); } });
    // Once a day one helper reads the public world and drafts a post or a reply for the owner to pass.
    each(() => { if (this.s.worldPosts.due(now)) { started.push("world-post"); void this.s.worldPosts.look(now).catch(() => undefined); } });
    // Every 15 minutes Opal glances over everything, and raises one thing or nothing.
    each(() => { if (this.s.heartbeat.due(now)) { started.push("h_first/heartbeat"); void this.s.heartbeat.beat(now).catch(() => undefined); } });
    // Every few hours, unseen, the pages that changed are pictured and looked at; what the look found is worked a page at a time.
    each(() => { if (this.s.polish.due(now)) { started.push("h_first/polish"); void this.s.polish.pass(now).catch(() => undefined); } });
    each(() => { if (this.s.polish.workDue(now)) { started.push("h_first/polish-work"); void this.s.polish.work().catch(() => undefined); } });
    if (now.getTime() - Number(this.s.egg.db.meta("growth:reviewed") ?? 0) > 24 * 3600_000) void this.s.growth.reviewAll("daily").catch(() => undefined);
    each(() => { void this.s.night.tick(now).catch(() => undefined); });
    each(() => this.s.evolution.tick(now));
    return started;
  }

  /** Starts one routine now, here or on the hatchling's own computer. `why` says what woke it, when not its clock. */
  fire(h: Hatchling, r: Routine, origin: "schedule" | "action", why?: string): Promise<unknown> {
    if (h.kind === "reviewer" && r.id === LEGACY_ROUTINE) return this.s.growth.reviewAll("scheduled");
    const task = why ? `${routineTask(r)}\n${why}` : routineTask(r);
    if (h.runs === "cloud+local") return this.s.cloud.runNow(h, task, origin === "schedule");
    const extra = h.kind === "analyst" || h.kind === "keeper" ? this.s.growth.usageNotes() : undefined;
    return this.s.runs.start({ hatchling: h.id, request: task, origin, extra });
  }

  /** The owner starts a routine by hand. With no routine named, the hatchling's first one, or its job. */
  run(h: Hatchling, origin: "schedule" | "action", routine?: string): Promise<unknown> {
    const routines = routinesOf(h);
    const r = routine ? routines.find((x) => x.id === routine) : routines[0];
    if (routine && !r) return Promise.reject(new Error("No such routine"));
    if (r) return this.fire(h, r, origin);
    if (h.runs === "cloud+local") return this.s.cloud.runNow(h, h.job);
    return this.s.runs.start({ hatchling: h.id, request: h.job, origin });
  }

  /** After a build: routines started by a build run, and growth is reviewed. */
  afterBuild(): void {
    for (const h of Object.values(this.s.egg.definition.hatchlings)) {
      if (h.kind === "reviewer") continue;
      for (const r of routinesOf(h)) if (!r.paused && r.when.some((t) => t.kind === "build")) void this.fire(h, r, "schedule").catch(() => undefined);
    }
    void this.s.growth.reviewAll("after-build").catch(() => undefined);
  }
}
