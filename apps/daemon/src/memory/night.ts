import type { Bubble, DailyHandoff } from "@egg/schema";
import type { Services } from "../services.ts";
import { readNight } from "./read.ts";
import { handoffFor, keep } from "./store.ts";
import { readTalk, talksDue } from "./talks.ts";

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
    if (runs.running().length) return Promise.resolve();
    const last = db.get<{ id: string; at: string }>(`SELECT id,at FROM stage WHERE ${owner} ORDER BY at DESC,rowid DESC LIMIT 1`);
    if (!last || now.getTime() - Date.parse(last.at) < QUIET) return Promise.resolve();
    // After 5, catch up only if a conversation already had words during or before the missed window.
    const cutoff = new Date(window);
    cutoff.setHours(5, 0, 0, 0);
    const thread = stage.thread;
    const cursor = db.meta("night:read:" + thread);
    const after = cursor ? db.get<{ seq: number }>("SELECT rowid AS seq FROM stage WHERE id=?", cursor)?.seq ?? 0 : 0;
    const handoff = db.meta("night:day") !== day && !!db.get(`SELECT 1 FROM stage WHERE thread=? AND rowid>? AND at<? AND ${owner}
      AND coalesce(json_extract(json,'$.source'),'chat')='chat' LIMIT 1`, thread, after, cutoff.toISOString());
    const talks = talksDue(this.s, cutoff);
    if (!handoff && !talks.length) return Promise.resolve();

    const controller = new AbortController();
    this.active = controller;
    const unsubscribe = egg.stream.subscribe(ev => {
      if (ev.type === "thread" || (ev.type === "bubble" && (!ev.bubble.talk || ev.bubble.who === "user")) ||
        ev.type === "card" || ev.type === "card.remove" || ev.type === "run" && ev.event.type === "status" && ev.event.status === "running") controller.abort();
    });
    // Also check persisted words: a turn delivered to another thread need not emit a stage event.
    const still = () => !controller.signal.aborted && !runs.running().length &&
      last.id === db.get<{ id: string }>(`SELECT id FROM stage WHERE ${owner} ORDER BY at DESC,rowid DESC LIMIT 1`)?.id;
    this.pending = (async () => {
      // Helpers' conversations first: they open no new day, so nothing they keep puts the handoff off.
      for (const talk of talks) { controller.signal.throwIfAborted(); await readTalk(this.s, talk, controller.signal, still); }
      if (handoff) await this.handoff(thread, after, day, now, controller.signal, () => still() && stage.thread === thread && db.meta("night:day") !== day);
    })().catch(() => { if (!controller.signal.aborted) this.retryAfter = now.getTime() + QUIET; })
      .finally(() => { unsubscribe(); this.pending = undefined; this.active = undefined; });
    return this.pending;
  }

  /** Opal's thread: its facts, a short handoff, and a new dated thread that starts from it. */
  private async handoff(thread: string, after: number, day: string, now: Date, signal: AbortSignal, still: () => boolean): Promise<void> {
    const { egg, stage } = this.s;
    const db = egg.db;
    const rows = db.all<{ id: string; json: string }>(`SELECT id,json FROM stage WHERE thread=? AND rowid>? AND kind='bubble'
      AND coalesce(json_extract(json,'$.source'),'chat')='chat' AND json_extract(json,'$.mark') IS NULL ORDER BY rowid`, thread, after);
    const before = handoffFor(db, thread);
    const cards = db.all<DailyHandoff["cards"][number]>(`SELECT id,thread,coalesce(json_extract(json,'$.content.title'),
      json_extract(json,'$.content.question'),json_extract(json,'$.topic'),json_extract(json,'$.kind')) AS title
      FROM stage WHERE kind='card' AND thread=? ORDER BY at DESC,rowid DESC LIMIT 60`, thread);
    const result = await readNight(this.s, rows.map(r => JSON.parse(r.json) as Bubble), [...cards, ...(before?.cards ?? [])], before?.summary ?? "", signal);
    if (signal.aborted || !still()) return;
    const next = db.transaction(() => {
      for (const m of result.facts) keep(db, { subject: m.subject, fact: m.fact, thread, bubble: m.bubble, card: m.card ?? null, by: "night",
        at: db.get<{ at: string }>("SELECT at FROM stage WHERE id=?", m.bubble)!.at });
      const id = stage.createThread(now.toLocaleDateString(undefined, { month: "short", day: "numeric" }));
      db.run("INSERT INTO daily_handoffs(thread,previous,summary,cards) VALUES(?,?,?,?)", id, thread, result.summary, JSON.stringify(result.links));
      db.setMeta("night:read:" + thread, rows.at(-1)!.id);
      db.setMeta("night:day", day);
      return id;
    });
    egg.stream.emit({ type: "thread", id: next });
  }
}
