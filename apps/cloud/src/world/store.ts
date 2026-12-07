// What the world keeps: where everything stands, by cell, and how often each thing was opened.
// The layout is replaced whole when it is built again; opens are kept across builds.
import type { OwnLive, OwnMini } from "@egg/schema/own-world";
import type { CellRange, WorldBounds, WorldPillar, WorldStream, WorldTag, WorldThing } from "@egg/schema/world";
import { WORLD } from "@egg/schema/world";
import type { Sql } from "../store/sql.ts";
import type { Laid } from "./layout.ts";

export function migrateWorld(sql: Sql): void {
  sql.exec("CREATE TABLE IF NOT EXISTS kept (k TEXT PRIMARY KEY, v TEXT NOT NULL)");
  sql.exec("CREATE TABLE IF NOT EXISTS pillars (id TEXT PRIMARY KEY, cx INTEGER NOT NULL, cz INTEGER NOT NULL, body TEXT NOT NULL)");
  sql.exec("CREATE TABLE IF NOT EXISTS tags (id TEXT PRIMARY KEY, cx INTEGER NOT NULL, cz INTEGER NOT NULL, body TEXT NOT NULL)");
  sql.exec("CREATE TABLE IF NOT EXISTS things (id TEXT NOT NULL, tag TEXT NOT NULL, main INTEGER NOT NULL, shown INTEGER NOT NULL, cx INTEGER NOT NULL, cz INTEGER NOT NULL, body TEXT NOT NULL, PRIMARY KEY (id, tag))");
  sql.exec("CREATE INDEX IF NOT EXISTS things_cell ON things (cx, cz)");
  sql.exec("CREATE INDEX IF NOT EXISTS tags_cell ON tags (cx, cz)");
  sql.exec("CREATE TABLE IF NOT EXISTS opens (id TEXT PRIMARY KEY, n INTEGER NOT NULL)");
  sql.exec("CREATE TABLE IF NOT EXISTS opened_by (id TEXT NOT NULL, who TEXT NOT NULL, day INTEGER NOT NULL, PRIMARY KEY (id, who))");
  sql.exec("CREATE TABLE IF NOT EXISTS lives (id TEXT PRIMARY KEY, body TEXT NOT NULL, seen INTEGER NOT NULL)");
  sql.exec("CREATE TABLE IF NOT EXISTS minis (id TEXT PRIMARY KEY, key TEXT NOT NULL, body TEXT NOT NULL)");
}

export type Built = { builtAt: string; bounds: WorldBounds; pillars: number; tags: number; things: number };
const EMPTY: Built = { builtAt: "", bounds: { minX: 0, maxX: 0, minZ: 0, maxZ: 0 }, pillars: 0, tags: 0, things: 0 };

export function builtOf(sql: Sql): Built {
  const row = sql.exec<{ v: string }>("SELECT v FROM kept WHERE k = 'built'")[0];
  return row ? (JSON.parse(row.v) as Built) : EMPTY;
}

/** Replaces the whole layout. The caller runs this inside one transaction, so nobody is sent half of it. */
export function putLayout(sql: Sql, laid: Laid, now: Date): Built {
  for (const table of ["pillars", "tags", "things"]) sql.exec(`DELETE FROM ${table}`);
  for (const p of laid.pillars) sql.exec("INSERT INTO pillars (id, cx, cz, body) VALUES (?, ?, ?, ?)", p.id, p.cx, p.cz, JSON.stringify(p));
  for (const t of laid.tags) sql.exec("INSERT INTO tags (id, cx, cz, body) VALUES (?, ?, ?, ?)", t.id, t.cx, t.cz, JSON.stringify(t));
  for (const t of laid.things) sql.exec("INSERT INTO things (id, tag, main, shown, cx, cz, body) VALUES (?, ?, ?, ?, ?, ?, ?)", t.id, t.tag, t.main ? 1 : 0, t.tier === "hidden" ? 0 : 1, t.cx, t.cz, JSON.stringify(t));
  const built: Built = { builtAt: now.toISOString(), bounds: laid.bounds, pillars: laid.pillars.length, tags: laid.tags.length, things: new Set(laid.things.map((t) => t.id)).size };
  sql.exec("INSERT OR REPLACE INTO kept (k, v) VALUES ('built', ?)", JSON.stringify(built));
  return built;
}

const LIMIT = 20_000;
const clampCell = (n: number): number => Math.max(-10_000, Math.min(10_000, Math.trunc(Number.isFinite(n) ? n : 0)));
export function cellsOf(range: Partial<CellRange>): CellRange {
  const x = [clampCell(range.x0 ?? -2), clampCell(range.x1 ?? 2)].sort((a, b) => a - b) as [number, number];
  const z = [clampCell(range.z0 ?? -2), clampCell(range.z1 ?? 2)].sort((a, b) => a - b) as [number, number];
  // Nobody is sent more than the widest screen asks for.
  const most = WORLD.range * 2 + 4;
  return { x0: x[0], x1: Math.min(x[1], x[0] + most), z0: z[0], z1: Math.min(z[1], z[0] + most) };
}
const widen = (c: CellRange, by: number): CellRange => ({ x0: c.x0 - by, x1: c.x1 + by, z0: c.z0 - by, z1: c.z1 + by });
const within = <T>(sql: Sql, table: string, c: CellRange, extra = ""): T[] =>
  sql.exec<{ body: string }>(`SELECT body FROM ${table} WHERE cx BETWEEN ? AND ? AND cz BETWEEN ? AND ? ${extra} LIMIT ${LIMIT}`, c.x0, c.x1, c.z0, c.z1).map((r) => JSON.parse(r.body) as T);

/** The cells asked for. Pillars and topics come from further off than things. */
export function streamOf(sql: Sql, asked: Partial<CellRange>): WorldStream {
  const cells = cellsOf(asked);
  return {
    builtAt: builtOf(sql).builtAt, cells,
    pillars: within<WorldPillar>(sql, "pillars", widen(cells, WORLD.pillarPad)),
    tags: within<WorldTag>(sql, "tags", widen(cells, WORLD.tagPad)),
    things: within<WorldThing>(sql, "things", cells, "AND shown = 1"),
  };
}

/** Where each of these things stands: by its first topic, else by any. */
export function placesOf(sql: Sql, ids: string[]): Map<string, WorldThing> {
  const out = new Map<string, WorldThing>();
  for (const id of ids.slice(0, 60)) {
    const row = sql.exec<{ body: string }>("SELECT body FROM things WHERE id = ? ORDER BY main DESC LIMIT 1", id)[0];
    if (row) out.set(id, JSON.parse(row.body) as WorldThing);
  }
  return out;
}

export function opensOf(sql: Sql): Map<string, number> {
  return new Map(sql.exec<{ id: string; n: number }>("SELECT id, n FROM opens").map((r) => [r.id, r.n]));
}
export function addOpen(sql: Sql, id: string): void {
  sql.exec("INSERT INTO opens (id, n) VALUES (?, 1) ON CONFLICT (id) DO UPDATE SET n = n + 1", id);
}
/** One open a day from one address: coming back as a new guest does not count again. True when it counted. */
export function openOnce(sql: Sql, id: string, who: string, day: number): boolean {
  if (sql.exec("SELECT 1 FROM opened_by WHERE id = ? AND who = ? AND day = ?", id, who, day).length) return false;
  sql.exec("INSERT INTO opened_by (id, who, day) VALUES (?, ?, ?) ON CONFLICT (id, who) DO UPDATE SET day = excluded.day", id, who, day);
  addOpen(sql, id);
  return true;
}
/** Opens of things that are no longer listed are dropped, and who opened what before yesterday is forgotten. */
export function keepOpens(sql: Sql, listed: Set<string>, day: number): void {
  for (const row of sql.exec<{ id: string }>("SELECT id FROM opens")) if (!listed.has(row.id)) sql.exec("DELETE FROM opens WHERE id = ?", row.id);
  sql.exec("DELETE FROM opened_by WHERE day < ?", day - 1);
}

/** Worlds of someone's own with people in them now (plan/36-own-worlds.md), and when each last said so: kept so a woken world still shows them. */
export function livesOf(sql: Sql): Map<string, { live: OwnLive; seen: number }> {
  return new Map(sql.exec<{ id: string; body: string; seen: number }>("SELECT id, body, seen FROM lives ORDER BY id").map((r) => [r.id, { live: JSON.parse(r.body) as OwnLive, seen: r.seen }]));
}
export const keepLive = (sql: Sql, live: OwnLive, seen: number): void => void sql.exec("INSERT OR REPLACE INTO lives (id, body, seen) VALUES (?, ?, ?)", live.id, JSON.stringify(live), seen);
export function dropLive(sql: Sql, id: string): void {
  sql.exec("DELETE FROM lives WHERE id = ?", id);
  sql.exec("DELETE FROM minis WHERE id = ?", id);
}

/** A live world's miniature (plan/36-own-worlds.md): kept apart from what it says of itself every beat, and read only for viewers near it. */
export const keepMini = (sql: Sql, id: string, mini: OwnMini): void => void sql.exec("INSERT OR REPLACE INTO minis (id, key, body) VALUES (?, ?, ?)", id, mini.key, JSON.stringify(mini));
export const miniKeyOf = (sql: Sql, id: string): string => sql.exec<{ key: string }>("SELECT key FROM minis WHERE id = ?", id)[0]?.key ?? "";
export function miniOfLive(sql: Sql, id: string): OwnMini | null {
  const row = sql.exec<{ body: string }>("SELECT body FROM minis WHERE id = ?", id)[0];
  return row ? (JSON.parse(row.body) as OwnMini) : null;
}
