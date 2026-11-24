// One numbered event stream per egg: data changes, definition reloads and run events.
// Subscribers resume from the last number they saw.
import type { StreamEvent, StreamEventBody } from "@egg/schema";
import type { Db } from "./data/db.ts";

type Listener = (event: StreamEvent) => void;

export class Stream {
  private listeners = new Set<Listener>();
  private db: Db;
  constructor(db: Db) {
    this.db = db;
    // Text deltas are high volume and worthless after the fact; keep the stream table from growing without bound.
    db.run("DELETE FROM events WHERE seq < (SELECT COALESCE(MAX(seq), 0) - 20000 FROM events)");
  }

  emit(body: StreamEventBody): StreamEvent {
    const at = new Date().toISOString();
    const { lastInsertRowid } = this.db.run("INSERT INTO events (at, json) VALUES (?, ?)", at, JSON.stringify(body));
    const event = { ...body, seq: lastInsertRowid, at } as StreamEvent;
    for (const l of this.listeners) { try { l(event); } catch { /* a slow or broken subscriber never blocks the egg */ } }
    return event;
  }

  since(seq: number, limit = 5000): StreamEvent[] {
    return this.db.all<{ seq: number; at: string; json: string }>("SELECT seq, at, json FROM events WHERE seq > ? ORDER BY seq LIMIT ?", seq, limit)
      .map((r) => ({ ...JSON.parse(r.json), seq: r.seq, at: r.at }));
  }

  get head(): number { return this.db.get<{ s: number | null }>("SELECT MAX(seq) AS s FROM events")?.s ?? 0; }
  subscribe(listener: Listener): () => void { this.listeners.add(listener); return () => this.listeners.delete(listener); }
}
