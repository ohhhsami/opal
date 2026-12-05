// What one published thing keeps in its own object: its settings, the data it was published with, the shared state
// (Yjs updates, as they came), and a small store per visitor. A thing has one room everyone shares, and tables: rooms
// named by whoever opened them (a game shared in the world), each with a shared state of its own.
import { clearGame, migrateGame } from "./game.ts";
import { Site } from "@egg/schema";
import * as Y from "yjs";
import type { Sql } from "../store/sql.ts";

const PART = 1_000_000;        // a stored value tops out at 2 MB
export const COMPACT_AFTER = 200;
export const MINE_KEYS = 200;
export const MINE_BYTES = 64 * 1024;

export function migrateSite(sql: Sql): void {
  migrateGame(sql);
  sql.exec("CREATE TABLE IF NOT EXISTS kept (key TEXT NOT NULL, part INTEGER NOT NULL, value TEXT NOT NULL, PRIMARY KEY (key, part))");
  sql.exec("CREATE TABLE IF NOT EXISTS updates (seq INTEGER NOT NULL, part INTEGER NOT NULL, data BLOB NOT NULL, PRIMARY KEY (seq, part))");
  sql.exec("CREATE TABLE IF NOT EXISTS mine (account TEXT NOT NULL, key TEXT NOT NULL, value TEXT NOT NULL, PRIMARY KEY (account, key))");
  sql.exec("CREATE TABLE IF NOT EXISTS table_updates (room TEXT NOT NULL, seq INTEGER NOT NULL, part INTEGER NOT NULL, data BLOB NOT NULL, PRIMARY KEY (room, seq, part))");
  sql.exec("CREATE TABLE IF NOT EXISTS tables (room TEXT PRIMARY KEY, seen INTEGER NOT NULL)");
}

export function keep(sql: Sql, key: string, text: string): void {
  sql.exec("DELETE FROM kept WHERE key = ?", key);
  for (let i = 0, part = 0; i < text.length || part === 0; i += PART, part += 1) sql.exec("INSERT INTO kept (key, part, value) VALUES (?, ?, ?)", key, part, text.slice(i, i + PART));
}
export const kept = (sql: Sql, key: string): string | null => {
  const rows = sql.exec<{ value: string }>("SELECT value FROM kept WHERE key = ? ORDER BY part", key);
  return rows.length ? rows.map((r) => r.value).join("") : null;
};

export function getSite(sql: Sql): Site | null {
  const text = kept(sql, "site");
  return text ? Site.parse(JSON.parse(text)) : null;
}
export const putSite = (sql: Sql, site: Site): void => keep(sql, "site", JSON.stringify(site));
export const putData = (sql: Sql, data: unknown): void => keep(sql, "data", JSON.stringify(data ?? {}));
export const getData = (sql: Sql): unknown => JSON.parse(kept(sql, "data") ?? "{}");

export function wipe(sql: Sql): void {
  clearGame(sql);
  for (const table of ["kept", "updates", "mine", "table_updates", "tables"]) sql.exec(`DELETE FROM ${table}`);
}

const bytes = (value: unknown): Uint8Array => (value instanceof Uint8Array ? value : new Uint8Array(value as ArrayBuffer));

/** Where a room's updates are kept. The room everyone shares (no name) is the table it always was. */
const keptIn = (room: string): { from: string; args: string[] } => (room ? { from: "table_updates WHERE room = ?", args: [room] } : { from: "updates WHERE 1 = 1", args: [] });

export function addUpdate(sql: Sql, update: Uint8Array, room = ""): void {
  const { from, args } = keptIn(room);
  const seq = (sql.exec<{ n: number | null }>(`SELECT MAX(seq) AS n FROM ${from}`, ...args)[0]?.n ?? 0) + 1;
  for (let i = 0, part = 0; i < update.length || part === 0; i += PART, part += 1) {
    if (room) sql.exec("INSERT INTO table_updates (room, seq, part, data) VALUES (?, ?, ?, ?)", room, seq, part, update.slice(i, i + PART));
    else sql.exec("INSERT INTO updates (seq, part, data) VALUES (?, ?, ?)", seq, part, update.slice(i, i + PART));
  }
}

export function updates(sql: Sql, room = ""): Uint8Array[] {
  const { from, args } = keptIn(room);
  const out: Uint8Array[] = [];
  let seq = -1;
  for (const row of sql.exec<{ seq: number; data: unknown }>(`SELECT seq, data FROM ${from} ORDER BY seq, part`, ...args)) {
    const data = bytes(row.data);
    if (row.seq === seq) {
      const last = out[out.length - 1]!;
      const joined = new Uint8Array(last.length + data.length);
      joined.set(last);
      joined.set(data, last.length);
      out[out.length - 1] = joined;
    } else out.push(data);
    seq = row.seq;
  }
  return out;
}
export function updateCount(sql: Sql, room = ""): number {
  const { from, args } = keptIn(room);
  return sql.exec<{ n: number }>(`SELECT COUNT(DISTINCT seq) AS n FROM ${from}`, ...args)[0]?.n ?? 0;
}

/** Many small updates become one, so a newcomer is sent the state and not its whole history. */
export function compact(sql: Sql, room = ""): void {
  const all = updates(sql, room);
  if (all.length < 2) return;
  const merged = Y.mergeUpdates(all);
  if (room) sql.exec("DELETE FROM table_updates WHERE room = ?", room);
  else sql.exec("DELETE FROM updates");
  addUpdate(sql, merged, room);
}

/** A table nobody has opened for this long is cleared: its game ended with the share it was made for. */
export const TABLE_IDLE_MS = 24 * 60 * 60 * 1000;
/** Tables one thing keeps at a time. */
export const TABLES_MOST = 400;
/**
 * Someone sits down at a table. Tables left idle with nobody at them are cleared first. False when the thing
 * already keeps its most tables and this would be one more.
 */
export function seatAt(sql: Sql, room: string, now: number, inUse: ReadonlySet<string>): boolean {
  const idle = sql.exec<{ room: string }>("SELECT room FROM tables WHERE seen < ?", now - TABLE_IDLE_MS).map((r) => r.room).filter((r) => r !== room && !inUse.has(r));
  for (const gone of idle) {
    clearGame(sql, gone);
    sql.exec("DELETE FROM table_updates WHERE room = ?", gone);
    sql.exec("DELETE FROM tables WHERE room = ?", gone);
  }
  const known = sql.exec<{ n: number }>("SELECT COUNT(*) AS n FROM tables WHERE room = ?", room)[0]?.n ?? 0;
  const all = sql.exec<{ n: number }>("SELECT COUNT(*) AS n FROM tables")[0]?.n ?? 0;
  if (!known && all >= TABLES_MOST) return false;
  sql.exec("INSERT OR REPLACE INTO tables (room, seen) VALUES (?, ?)", room, now);
  return true;
}
export const tablesOf = (sql: Sql): string[] => sql.exec<{ room: string }>("SELECT room FROM tables ORDER BY room").map((r) => r.room);

export function mineGet(sql: Sql, account: string, key: string): unknown {
  const row = sql.exec<{ value: string }>("SELECT value FROM mine WHERE account = ? AND key = ?", account, key)[0];
  return row ? JSON.parse(row.value) : null;
}
/** False when it is too large or this visitor already keeps too many keys. */
export function mineSet(sql: Sql, account: string, key: string, value: unknown): boolean {
  if (value === null || value === undefined) {
    sql.exec("DELETE FROM mine WHERE account = ? AND key = ?", account, key);
    return true;
  }
  const text = JSON.stringify(value);
  if (key.length > 100 || text.length > MINE_BYTES) return false;
  const has = sql.exec<{ n: number }>("SELECT COUNT(*) AS n FROM mine WHERE account = ? AND key != ?", account, key)[0]?.n ?? 0;
  if (has >= MINE_KEYS) return false;
  sql.exec("INSERT OR REPLACE INTO mine (account, key, value) VALUES (?, ?, ?)", account, key, text);
  return true;
}
