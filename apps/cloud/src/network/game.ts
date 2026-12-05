// A move tests every mentioned square or turn against the room before changing any of them.
import type { GameRules } from "@egg/schema";
import { z } from "zod";
import type { Sql } from "../store/sql.ts";

const Key = z.string().min(1).max(128);
const Cell = z.object({ key: Key, before: z.json().optional(), after: z.json().optional(), checkOnly: z.boolean().optional() });
export const Move = z.object({ type: z.literal("move"), id: z.uuid(), room: z.string().max(40), revision: z.string().max(40), changes: z.array(Cell).min(1).max(64) });
export type Move = z.infer<typeof Move>;
export type Outcome = { type: "moved"; id: string; player: string; seq: number; accepted: boolean; changes: {key: string; after?: unknown}[] };

export function migrateGame(sql: Sql): void {
  sql.exec("CREATE TABLE IF NOT EXISTS legacy_rooms(room TEXT PRIMARY KEY,revision TEXT NOT NULL)");
  sql.exec("CREATE TABLE IF NOT EXISTS games(room TEXT PRIMARY KEY, revision TEXT NOT NULL)");
  sql.exec("CREATE TABLE IF NOT EXISTS game_cells(room TEXT,key TEXT,value TEXT NOT NULL,PRIMARY KEY(room,key))");
  sql.exec("CREATE TABLE IF NOT EXISTS game_moves(seq INTEGER PRIMARY KEY AUTOINCREMENT,room TEXT,player TEXT,id TEXT,result TEXT,UNIQUE(room,player,id))");
}
export function clearGame(sql: Sql, room?: string): void {
  for (const table of ["games","game_cells","game_moves","legacy_rooms"]) {
    if (room === undefined) sql.exec(`DELETE FROM ${table}`);
    else sql.exec(`DELETE FROM ${table} WHERE room=?`, room);
  }
}
export const pinned = (sql: Sql, room: string): string | undefined =>
  sql.exec<{ revision: string }>("SELECT revision FROM games WHERE room=?", room)[0]?.revision;
export function joinGame(sql: Sql, room: string, revision: string): string {
  sql.exec("INSERT OR IGNORE INTO games VALUES(?,?)", room, revision);
  return pinned(sql, room)!;
}
export function gameSnapshot(sql: Sql, room: string) {
  const cells = sql.exec<{key: string;value: string}>("SELECT key,value FROM game_cells WHERE room=?", room);
  const seq = sql.exec<{ seq: number }>("SELECT coalesce(max(seq),0) AS seq FROM game_moves WHERE room=?", room)[0]!.seq;
  return { type: "game" as const, revision: pinned(sql, room)!, room, seq, cells: Object.fromEntries(cells.map(c => [c.key, JSON.parse(c.value)])) };
}
export function applyMove(sql: Sql, room: string, player: string, canPlay: boolean, move: Move, rules?: GameRules, seat?: string): { outcome: Outcome; fresh: boolean } {
  const previous = sql.exec<{result: string}>("SELECT result FROM game_moves WHERE room=? AND player=? AND id=?", room, player, move.id)[0];
  if (previous) return { outcome: JSON.parse(previous.result), fresh: false };
  const turn = rules?.turnKey && sql.exec<{value: string}>("SELECT value FROM game_cells WHERE room=? AND key=?",room,rules.turnKey)[0]?.value;
  const accepted = (!turn || JSON.parse(turn) === seat) && canPlay && room === move.room && pinned(sql, room) === move.revision &&
    new Set(move.changes.map(c => c.key)).size === move.changes.length && move.changes.every(c => {
      const cell = sql.exec<{value: string}>("SELECT value FROM game_cells WHERE room=? AND key=?", room, c.key)[0];
      if (cell?.value !== JSON.stringify(c.before)) return false;
      if (!rules || c.checkOnly) return true;
      const rule = rules.cells.find(r => c.key.startsWith(r.prefix));
      return !!rule && (!rule.emptyOnly || !cell) && (!rule.values || typeof c.after === "string" && rule.values.includes(c.after));
    });
  const changes = accepted ? move.changes.filter(c => !c.checkOnly).map(({ key, after }) => ({ key, after })) : [];
  for (const c of changes) {
    if (c.after === undefined) sql.exec("DELETE FROM game_cells WHERE room=? AND key=?", room, c.key);
    else sql.exec("INSERT OR REPLACE INTO game_cells VALUES(?,?,?)", room, c.key, JSON.stringify(c.after));
  }
  const { seq } = sql.exec<{seq: number}>("INSERT INTO game_moves(room,player,id) VALUES(?,?,?) RETURNING seq", room, player, move.id)[0]!;
  const outcome: Outcome = { type: "moved", id: move.id, seq, player, accepted, changes };
  sql.exec("UPDATE game_moves SET result=? WHERE seq=?", JSON.stringify(outcome), seq);
  return { outcome, fresh: true };
}
