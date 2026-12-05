// The append-only inbox. seq goes up by one and is never reused. The pull is the source of truth.
import { InboxItem, type InboxAck } from "@egg/schema";
import { bumpMeta, getMeta, setMeta, type Sql } from "./sql.ts";

export type NewItem = Pick<InboxItem, "key" | "run" | "baseCommit" | "kind" | "risk" | "payload" | "why" | "sources">;
export type Appended = { seq: number; key: string; fresh: boolean };

type InboxRow = {
  seq: number; key: string; run: string; at: string; base_commit: string | null; kind: string; risk: string;
  payload: string; why: string; sources: string; outcome: string | null; note: string | null;
};

const PAGE = 500;

export function inboxSeq(sql: Sql): number {
  return getMeta<number>(sql, "inbox.seq") ?? 0;
}

export function ackedSeq(sql: Sql): number {
  return getMeta<number>(sql, "inbox.acked") ?? 0;
}

/** Appends once per key. A repeat returns the first seq and changes nothing. */
export function appendItem(sql: Sql, hatchling: string, item: NewItem, now: Date): Appended {
  const seen = sql.exec<{ seq: number }>(`SELECT seq FROM inbox WHERE key = ?`, item.key)[0];
  if (seen) return { seq: seen.seq, key: item.key, fresh: false };
  const at = now.toISOString();
  const whole = InboxItem.parse({ ...item, seq: inboxSeq(sql) + 1, hatchling, at });
  const seq = bumpMeta(sql, "inbox.seq");
  sql.exec(
    `INSERT INTO inbox (seq, key, run, at, base_commit, kind, risk, payload, why, sources) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    seq, whole.key, whole.run, at, whole.baseCommit, whole.kind, whole.risk, JSON.stringify(whole.payload ?? null), whole.why, JSON.stringify(whole.sources),
  );
  return { seq, key: whole.key, fresh: true };
}

export function pull(sql: Sql, hatchling: string, after: number, limit = PAGE): { items: InboxItem[]; cursor: number } {
  const from = Number.isFinite(after) && after > 0 ? Math.floor(after) : 0;
  const rows = sql.exec<InboxRow>(`SELECT * FROM inbox WHERE seq > ? ORDER BY seq LIMIT ?`, from, limit);
  const items = rows.map((r) => toItem(r, hatchling));
  return { items, cursor: items.length ? items[items.length - 1]!.seq : from };
}

/** Records what the local half did. A later ack for the same seq replaces the earlier one (held, then applied). */
export function ack(sql: Sql, body: InboxAck, now: Date, changed?: (r: InboxAck["results"][number], run: string) => void): { ackedSeq: number; recorded: number } {
  let recorded = 0;
  for (const r of body.results) {
    const hit = sql.exec(`UPDATE inbox SET outcome = ?, note = ?, acked_at = ? WHERE seq = ? AND (outcome IS NULL OR outcome = 'held') AND (outcome IS NOT ? OR note IS NOT ?) RETURNING run`, r.outcome, r.note ?? null, now.toISOString(), r.seq, r.outcome, r.note ?? null);
    recorded += hit.length;
    if (hit[0]) changed?.(r, String(hit[0].run));
  }
  const next = Math.max(ackedSeq(sql), Math.min(body.cursor, inboxSeq(sql)));
  setMeta(sql, "inbox.acked", next);
  return { ackedSeq: next, recorded };
}

export type Rejection = { seq: number; kind: string; outcome: string; why: string; note: string | null };

/** What the local half turned down, newest first. The next run reads these so it stops repeating them. */
export function rejections(sql: Sql, limit = 12): Rejection[] {
  return sql.exec<Rejection>(`SELECT seq, kind, outcome, why, note FROM inbox WHERE outcome IN ('rejected', 'stale') ORDER BY seq DESC LIMIT ?`, limit);
}

function toItem(r: InboxRow, hatchling: string): InboxItem {
  return {
    seq: r.seq, key: r.key, hatchling, run: r.run, at: r.at, baseCommit: r.base_commit,
    kind: r.kind as InboxItem["kind"], risk: r.risk as InboxItem["risk"],
    payload: JSON.parse(r.payload), why: r.why, sources: JSON.parse(r.sources) as string[],
  };
}
