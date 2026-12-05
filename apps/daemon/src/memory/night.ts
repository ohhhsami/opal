import type { Bubble, DailyHandoff } from "@egg/schema";
import type { Services } from "../services.ts";
import { readNight } from "./read.ts";
import { handoffFor } from "./store.ts";

const QUIET = 10 * 60_000;
const localDay = (d: Date) => [d.getFullYear(), d.getMonth() + 1, d.getDate()].join("-");
const owner = "kind='bubble' AND json_extract(json,'$.who')='user'";

export class NightMemory {
  private active?: AbortController;
  private pending?: Promise<void>;
  private stopped = false;
  private retryAfter = 0;
  private s: Services;
  constructor(s: Services) { this.s = s; }

  async stop(): Promise<void> { this.stopped = true; this.active?.abort(); await this.pending; }

  tick(now = new Date()): Promise<void> {
    if (this.pending || this.stopped || now.getTime() < this.retryAfter) return this.pending ?? Promise.resolve();
    const { egg, stage, runs } = this.s;
    const db = egg.db;
    const window = new Date(now);
    if (now.getHours() < 2) window.setDate(window.getDate() - 1);
    const day = localDay(window);
    if (db.meta("night:day") === day || runs.running().length) return Promise.resolve();
    const thread = stage.thread;
    const last = db.get<{ id: string; at: string }>(`SELECT id,at FROM stage WHERE ${owner} ORDER BY at DESC,rowid DESC LIMIT 1`);
    if (!last || now.getTime() - Date.parse(last.at) < QUIET) return Promise.resolve();

    const cursor = db.meta("night:read:" + thread);
    const after = cursor ? db.get<{ seq: number }>("SELECT rowid AS seq FROM stage WHERE id=?", cursor)?.seq ?? 0 : 0;
    // After 5, catch up only if this thread already had conversation during or before the missed window.
    const cutoff = new Date(window);
    cutoff.setHours(5, 0, 0, 0);
    if (!db.get(`SELECT 1 FROM stage WHERE thread=? AND rowid>? AND at<? AND ${owner}
      AND coalesce(json_extract(json,'$.source'),'chat')='chat' LIMIT 1`, thread, after, cutoff.toISOString())) return Promise.resolve();
    const rows = db.all<{ id: string; json: string }>(`SELECT id,json FROM stage WHERE thread=? AND rowid>? AND kind='bubble'
      AND coalesce(json_extract(json,'$.source'),'chat')='chat' AND json_extract(json,'$.mark') IS NULL ORDER BY rowid`, thread, after);
    const before = handoffFor(db, thread);
    const cards = db.all<DailyHandoff["cards"][number]>(`SELECT id,thread,coalesce(json_extract(json,'$.content.title'),
      json_extract(json,'$.content.question'),json_extract(json,'$.topic'),json_extract(json,'$.kind')) AS title
      FROM stage WHERE kind='card' AND thread=? ORDER BY at DESC,rowid DESC LIMIT 60`, thread);
    const controller = new AbortController();
    this.active = controller;
    const unsubscribe = egg.stream.subscribe(ev => {
      if (ev.type === "thread" || (ev.type === "bubble" && (!ev.bubble.talk || ev.bubble.who === "user")) ||
        ev.type === "card" || ev.type === "card.remove" || ev.type === "run" && ev.event.type === "status" && ev.event.status === "running") controller.abort();
    });
    this.pending = readNight(this.s, rows.map(r => JSON.parse(r.json) as Bubble), [...cards, ...(before?.cards ?? [])], before?.summary ?? "", controller.signal)
      .then(result => {
        // Also check persisted words: a turn delivered to another thread need not emit a stage event.
        if (controller.signal.aborted || stage.thread !== thread || runs.running().length || db.meta("night:day") === day ||
          last.id !== db.get<{ id: string }>(`SELECT id FROM stage WHERE ${owner} ORDER BY at DESC,rowid DESC LIMIT 1`)?.id) return;
        const next = db.transaction(() => {
          for (const m of result.facts) {
            db.run(`INSERT INTO memories(subject,fact,thread,bubble,card,at) VALUES(?,?,?,?,?,?)
              ON CONFLICT(subject) DO UPDATE SET fact=excluded.fact,thread=excluded.thread,bubble=excluded.bubble,card=excluded.card,at=excluded.at
              WHERE excluded.at>=memories.at`, m.subject, m.fact, thread, m.bubble, m.card ?? null,
              db.get<{ at: string }>("SELECT at FROM stage WHERE id=?", m.bubble)!.at);
          }
          const id = stage.createThread(now.toLocaleDateString(undefined, { month: "short", day: "numeric" }));
          db.run("INSERT INTO daily_handoffs(thread,previous,summary,cards) VALUES(?,?,?,?)", id, thread, result.summary, JSON.stringify(result.links));
          db.setMeta("night:read:" + thread, rows.at(-1)!.id);
          db.setMeta("night:day", day);
          return id;
        });
        egg.stream.emit({ type: "thread", id: next });
      }).catch(() => { if (!controller.signal.aborted) this.retryAfter = now.getTime() + QUIET; })
      .finally(() => { unsubscribe(); this.pending = undefined; this.active = undefined; });
    return this.pending;
  }
}
