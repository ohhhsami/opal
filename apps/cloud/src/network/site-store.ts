// What one published thing keeps in its own object: its settings, the data it was published with, the shared state
// (Yjs updates, as they came), and a small store per visitor.
import { Site } from "@egg/schema";
import * as Y from "yjs";
import type { Sql } from "../store/sql.ts";

const PART = 1_000_000;        // a stored value tops out at 2 MB
export const COMPACT_AFTER = 200;
export const MINE_KEYS = 200;
export const MINE_BYTES = 64 * 1024;

export function migrateSite(sql: Sql): void {
  sql.exec("CREATE TABLE IF NOT EXISTS kept (key TEXT NOT NULL, part INTEGER NOT NULL, value TEXT NOT NULL, PRIMARY KEY (key, part))");
  sql.exec("CREATE TABLE IF NOT EXISTS updates (seq INTEGER NOT NULL, part INTEGER NOT NULL, data BLOB NOT NULL, PRIMARY KEY (seq, part))");
  sql.exec("CREATE TABLE IF NOT EXISTS mine (account TEXT NOT NULL, key TEXT NOT NULL, value TEXT NOT NULL, PRIMARY KEY (account, key))");
}

function keep(sql: Sql, key: string, text: string): void {
  sql.exec("DELETE FROM kept WHERE key = ?", key);
  for (let i = 0, part = 0; i < text.length || part === 0; i += PART, part += 1) sql.exec("INSERT INTO kept (key, part, value) VALUES (?, ?, ?)", key, part, text.slice(i, i + PART));
}
const kept = (sql: Sql, key: string): string | null => {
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
  for (const table of ["kept", "updates", "mine"]) sql.exec(`DELETE FROM ${table}`);
}

const bytes = (value: unknown): Uint8Array => (value instanceof Uint8Array ? value : new Uint8Array(value as ArrayBuffer));

export function addUpdate(sql: Sql, update: Uint8Array): void {
  const seq = (sql.exec<{ n: number | null }>("SELECT MAX(seq) AS n FROM updates")[0]?.n ?? 0) + 1;
  for (let i = 0, part = 0; i < update.length || part === 0; i += PART, part += 1) sql.exec("INSERT INTO updates (seq, part, data) VALUES (?, ?, ?)", seq, part, update.slice(i, i + PART));
}

export function updates(sql: Sql): Uint8Array[] {
  const out: Uint8Array[] = [];
  let seq = -1;
  for (const row of sql.exec<{ seq: number; data: unknown }>("SELECT seq, data FROM updates ORDER BY seq, part")) {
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
export const updateCount = (sql: Sql): number => sql.exec<{ n: number }>("SELECT COUNT(DISTINCT seq) AS n FROM updates")[0]?.n ?? 0;

/** Many small updates become one, so a newcomer is sent the state and not its whole history. */
export function compact(sql: Sql): void {
  const all = updates(sql);
  if (all.length < 2) return;
  const merged = Y.mergeUpdates(all);
  sql.exec("DELETE FROM updates");
  addUpdate(sql, merged);
}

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
