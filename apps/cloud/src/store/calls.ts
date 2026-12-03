// What the Hub keeps about phone calls: each call with its voice time, and the lines meant for the owner that
// arrived while no call was live. Design: plan/40-calls.md.
import { CALL_LIMITS, type CallRecord } from "@egg/schema";
import type { Sql } from "./sql.ts";

/** `pairing` is a caller giving the code: it becomes `owner` when the code is right. */
export type CallWho = "owner" | "pairing" | "contact";
export type CallRow = {
  id: string; dir: "in" | "out"; who: CallWho; chat: string; name: string;
  /** What to say when a call out is picked up. */
  text: string | null;
  state: "ringing" | "live" | "ended";
  at: string; answered_at: string | null; ended_at: string | null;
  seconds: number; model: string; helper: string | null; input: number; output: number; cached: number; reason: string | null;
  /** 1 when a hatchling asked for it, for the day's count of rings. */
  asked: number;
};

const DAY = 24 * 3600_000;

export function migrateCalls(sql: Sql): void {
  sql.exec(`CREATE TABLE IF NOT EXISTS calls (
    id TEXT PRIMARY KEY, dir TEXT NOT NULL, who TEXT NOT NULL, chat TEXT NOT NULL, name TEXT NOT NULL, text TEXT, state TEXT NOT NULL,
    at TEXT NOT NULL, answered_at TEXT, ended_at TEXT, seconds INTEGER NOT NULL DEFAULT 0, model TEXT NOT NULL, helper TEXT,
    input INTEGER NOT NULL DEFAULT 0, output INTEGER NOT NULL DEFAULT 0, cached INTEGER NOT NULL DEFAULT 0, reason TEXT, asked INTEGER NOT NULL DEFAULT 0)`);
  sql.exec(`CREATE TABLE IF NOT EXISTS call_kept (seq INTEGER PRIMARY KEY AUTOINCREMENT, text TEXT NOT NULL, at TEXT NOT NULL)`);
}

export function addCall(sql: Sql, c: Pick<CallRow, "id" | "dir" | "who" | "chat" | "name" | "text" | "state" | "model" | "helper"> & { asked?: boolean }, now: Date): void {
  // A year of calls is plenty to keep.
  sql.exec(`DELETE FROM calls WHERE at < ?`, new Date(now.getTime() - 365 * DAY).toISOString());
  sql.exec(`INSERT INTO calls (id, dir, who, chat, name, text, state, at, answered_at, model, helper, asked) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT DO NOTHING`,
    c.id, c.dir, c.who, c.chat, c.name, c.text, c.state, now.toISOString(), c.state === "live" ? now.toISOString() : null, c.model, c.helper, c.asked ? 1 : 0);
}

export const getCall = (sql: Sql, id: string): CallRow | null => sql.exec<CallRow>(`SELECT * FROM calls WHERE id = ?`, id)[0] ?? null;
export const openCalls = (sql: Sql): CallRow[] => sql.exec<CallRow>(`SELECT * FROM calls WHERE state != 'ended' ORDER BY at`);
export const callsSince = (sql: Sql, now: Date): number => sql.exec(`SELECT 1 FROM calls WHERE at >= ?`, new Date(now.getTime() - DAY).toISOString()).length;
export const ringsSince = (sql: Sql, now: Date): number => sql.exec(`SELECT 1 FROM calls WHERE asked = 1 AND at >= ?`, new Date(now.getTime() - DAY).toISOString()).length;

export function answered(sql: Sql, id: string, now: Date): void {
  sql.exec(`UPDATE calls SET state = 'live', answered_at = ? WHERE id = ? AND state = 'ringing'`, now.toISOString(), id);
}
/** The caller gave the code: the call is the owner's from here. */
export function nowOwner(sql: Sql, id: string, name: string): void {
  sql.exec(`UPDATE calls SET who = 'owner', name = ? WHERE id = ?`, name, id);
}
/** The service's own count of billed seconds. It only ever grows. */
export function setSeconds(sql: Sql, id: string, seconds: number): void {
  sql.exec(`UPDATE calls SET seconds = MAX(seconds, ?) WHERE id = ?`, Math.max(0, Math.round(seconds)), id);
}
export function addHelper(sql: Sql, id: string, input: number, output: number, cached: number): void {
  sql.exec(`UPDATE calls SET input = input + ?, output = output + ?, cached = cached + ? WHERE id = ?`, input, output, cached, id);
}
/** False when it had already ended. */
export function endCall(sql: Sql, id: string, reason: string, now: Date): boolean {
  return sql.exec(`UPDATE calls SET state = 'ended', ended_at = ?, reason = ? WHERE id = ? AND state != 'ended' RETURNING id`, now.toISOString(), reason.slice(0, 80), id).length > 0;
}

/** Calls of the last two days for the daemon, those still going first. A pairing call is nobody's yet and is left out. */
export function listCalls(sql: Sql, now: Date): CallRecord[] {
  return sql.exec<CallRow>(`SELECT * FROM calls WHERE who != 'pairing' AND at >= ? ORDER BY state = 'ended', at DESC LIMIT 100`, new Date(now.getTime() - 2 * DAY).toISOString()).map((r) => ({
    id: r.id, dir: r.dir, who: r.who === "contact" ? "contact" : "owner", name: r.name, state: r.state, at: r.at, endedAt: r.ended_at, seconds: r.seconds, model: r.model,
    helper: r.helper && (r.input || r.output) ? { model: r.helper, input: r.input, output: r.output, cached: r.cached } : null, reason: r.reason,
  }));
}

/** A line for the owner with no call to say it on. The oldest goes when there are too many. */
export function keepLine(sql: Sql, text: string, now: Date): void {
  sql.exec(`INSERT INTO call_kept (text, at) VALUES (?, ?)`, text.slice(0, 1500), now.toISOString());
  sql.exec(`DELETE FROM call_kept WHERE seq NOT IN (SELECT seq FROM call_kept ORDER BY seq DESC LIMIT ?)`, CALL_LIMITS.kept);
}

/** The lines kept, oldest first, each given once. */
export function takeLines(sql: Sql, now: Date): string[] {
  sql.exec(`DELETE FROM call_kept WHERE at < ?`, new Date(now.getTime() - CALL_LIMITS.keptMs).toISOString());
  return sql.exec<{ text: string; seq: number }>(`DELETE FROM call_kept RETURNING text, seq`).sort((a, b) => a.seq - b.seq).map((r) => r.text);
}
