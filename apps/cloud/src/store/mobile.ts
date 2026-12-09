// What one Mac's room keeps: its pinned host key and ticket key, the phones the Mac admitted, open pairing codes
// (as hashes) and sealed pushes waiting for their phone. plan/57-phone-app.md.
import { INBOX_MAX, INBOX_MS, PAIR_MS } from "@egg/schema/mobile";
import type { Sql } from "./sql.ts";

export type RoomPhone = { id: string; pub: string; name: string; added: number; last_at: number };
export type RoomPair = { id: string; hash: string; until: number; pub: string | null; name: string | null; state: "open" | "asked" | "admitted" | "refused"; device: string | null };

export function migrateMobile(sql: Sql): void {
  sql.exec(`CREATE TABLE IF NOT EXISTS mobile_room (k TEXT PRIMARY KEY, v TEXT NOT NULL)`);
  sql.exec(`CREATE TABLE IF NOT EXISTS mobile_phones (id TEXT PRIMARY KEY, pub TEXT NOT NULL, name TEXT NOT NULL, added INTEGER NOT NULL, last_at INTEGER NOT NULL DEFAULT 0)`);
  sql.exec(`CREATE TABLE IF NOT EXISTS mobile_pairs (id TEXT PRIMARY KEY, hash TEXT NOT NULL UNIQUE, until INTEGER NOT NULL, pub TEXT, name TEXT, state TEXT NOT NULL, device TEXT)`);
  sql.exec(`CREATE TABLE IF NOT EXISTS mobile_inbox (n INTEGER PRIMARY KEY AUTOINCREMENT, device TEXT NOT NULL, blob TEXT NOT NULL, at INTEGER NOT NULL)`);
}

export const roomGet = (sql: Sql, k: string): string | null => sql.exec<{ v: string }>(`SELECT v FROM mobile_room WHERE k = ?`, k)[0]?.v ?? null;
export const roomSet = (sql: Sql, k: string, v: string): void => void sql.exec(`INSERT INTO mobile_room (k, v) VALUES (?, ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v`, k, v);

export const phoneOf = (sql: Sql, id: string): RoomPhone | null => sql.exec<RoomPhone>(`SELECT * FROM mobile_phones WHERE id = ?`, id)[0] ?? null;
export const phoneIds = (sql: Sql): string[] => sql.exec<{ id: string }>(`SELECT id FROM mobile_phones ORDER BY added`).map((r) => r.id);
export const addPhone = (sql: Sql, p: Omit<RoomPhone, "last_at">): void =>
  void sql.exec(`INSERT INTO mobile_phones (id, pub, name, added) VALUES (?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET pub = excluded.pub, name = excluded.name`, p.id, p.pub, p.name, p.added);
export const phoneSeen = (sql: Sql, id: string, at: number): void => void sql.exec(`UPDATE mobile_phones SET last_at = ? WHERE id = ?`, at, id);
export function dropPhone(sql: Sql, id: string): void {
  sql.exec(`DELETE FROM mobile_phones WHERE id = ?`, id);
  sql.exec(`DELETE FROM mobile_inbox WHERE device = ?`, id);
}

/** Codes past their time are dropped, and answered pairs a while after, once the phone has had time to ask. */
const prunePairs = (sql: Sql, now: number): void => void sql.exec(`DELETE FROM mobile_pairs WHERE until < ?`, now - PAIR_MS);
export function openPair(sql: Sql, id: string, hash: string, until: number, now: number): void {
  prunePairs(sql, now);
  sql.exec(`INSERT INTO mobile_pairs (id, hash, until, state) VALUES (?, ?, ?, 'open') ON CONFLICT(hash) DO NOTHING`, id, hash, until);
}
export const pairByHash = (sql: Sql, hash: string): RoomPair | null => sql.exec<RoomPair>(`SELECT * FROM mobile_pairs WHERE hash = ?`, hash)[0] ?? null;
export const pairOf = (sql: Sql, id: string): RoomPair | null => sql.exec<RoomPair>(`SELECT * FROM mobile_pairs WHERE id = ?`, id)[0] ?? null;
export const askPair = (sql: Sql, id: string, pub: string, name: string): void => void sql.exec(`UPDATE mobile_pairs SET state = 'asked', pub = ?, name = ? WHERE id = ? AND state = 'open'`, pub, name, id);
export const endPair = (sql: Sql, id: string, state: "admitted" | "refused", device: string | null): void => void sql.exec(`UPDATE mobile_pairs SET state = ?, device = ? WHERE id = ?`, state, device, id);

export function keepPush(sql: Sql, device: string, blob: string, now: number): void {
  sql.exec(`DELETE FROM mobile_inbox WHERE at < ?`, now - INBOX_MS);
  sql.exec(`INSERT INTO mobile_inbox (device, blob, at) VALUES (?, ?, ?)`, device, blob, now);
  sql.exec(`DELETE FROM mobile_inbox WHERE device = ? AND n NOT IN (SELECT n FROM mobile_inbox WHERE device = ? ORDER BY n DESC LIMIT ?)`, device, device, INBOX_MAX);
}
/** What waits for a phone, oldest first. Taken, it is gone. */
export function takePushes(sql: Sql, device: string, now: number): { blob: string; at: number }[] {
  const kept = sql.exec<{ blob: string; at: number }>(`SELECT blob, at FROM mobile_inbox WHERE device = ? AND at >= ? ORDER BY n`, device, now - INBOX_MS);
  sql.exec(`DELETE FROM mobile_inbox WHERE device = ?`, device);
  return kept;
}
