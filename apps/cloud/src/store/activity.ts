// The activity log: every command, page visit and file change, readable in the app.
import type { ActivityEntry } from "@egg/schema";
import type { Sql } from "./sql.ts";

const KEEP = 20_000;
const MAX_TEXT = 2_000;

export type NewEntry = { run: string | null; kind: ActivityEntry["kind"]; text: string };

export function logActivity(sql: Sql, entry: NewEntry, now: Date): number {
  const text = entry.text.length > MAX_TEXT ? `${entry.text.slice(0, MAX_TEXT)}…` : entry.text;
  const row = sql.exec<{ seq: number }>(
    `INSERT INTO activity (at, run, kind, text) VALUES (?, ?, ?, ?) RETURNING seq`, now.toISOString(), entry.run, entry.kind, text,
  )[0]!;
  if (row.seq % 500 === 0) sql.exec(`DELETE FROM activity WHERE seq <= ?`, row.seq - KEEP);
  return row.seq;
}

export function listActivity(sql: Sql, after: number, limit = 500): ActivityEntry[] {
  const from = Number.isFinite(after) && after > 0 ? Math.floor(after) : 0;
  return sql.exec<ActivityEntry>(`SELECT seq, at, run, kind, text FROM activity WHERE seq > ? ORDER BY seq LIMIT ?`, from, limit);
}
