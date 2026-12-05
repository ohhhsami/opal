// What one world of someone's own keeps in its object's SQLite (plan/36-own-worlds.md): the world itself, each of
// its scenes whole, and the small state everyone inside agrees on. Pure functions over the Sql seam.
import { OWN_LIMITS, type OwnKind, type OwnScene, type OwnSize, type OwnWorld } from "@egg/schema/own-world";
import type { Sql } from "../store/sql.ts";
import { words } from "./clean.ts";
import { emptyScene, sizeOf } from "./normalise.ts";
import type { Held } from "./state.ts";

// A stored value tops out at 2 MB and a character can be three bytes, so large text is kept in pieces.
const PART = 400_000;
/** All of a world's shared state together, in bytes: it is sent whole to everyone who comes in. */
export const STATE_BYTES = 1_000_000;
const bytes = (text: string): number => new TextEncoder().encode(text).length;

export function migrateOwn(sql: Sql): void {
  sql.exec("CREATE TABLE IF NOT EXISTS kept (key TEXT NOT NULL, part INTEGER NOT NULL, value TEXT NOT NULL, PRIMARY KEY (key, part))");
  sql.exec("CREATE TABLE IF NOT EXISTS state (key TEXT PRIMARY KEY, value TEXT NOT NULL, who TEXT NOT NULL, size INTEGER NOT NULL)");
}

function keep(sql: Sql, key: string, text: string): void {
  sql.exec("DELETE FROM kept WHERE key = ?", key);
  for (let i = 0, part = 0; i < text.length || part === 0; i += PART, part += 1) sql.exec("INSERT INTO kept (key, part, value) VALUES (?, ?, ?)", key, part, text.slice(i, i + PART));
}
const kept = (sql: Sql, key: string): string | null => {
  const rows = sql.exec<{ value: string }>("SELECT value FROM kept WHERE key = ? ORDER BY part", key);
  return rows.length ? rows.map((r) => r.value).join("") : null;
};
const sceneKey = (id: string): string => `scene:${id}`;

export const getWorld = (sql: Sql): OwnWorld | null => { const text = kept(sql, "world"); return text ? (JSON.parse(text) as OwnWorld) : null; };
const putWorld = (sql: Sql, world: OwnWorld): void => keep(sql, "world", JSON.stringify(world));
export const getScene = (sql: Sql, id: string): OwnScene | null => { const text = kept(sql, sceneKey(id)); return text ? (JSON.parse(text) as OwnScene) : null; };

/** A small thing kept beside the world: where its first visitor came from, whether the shared world lists it. */
export const noteOf = <T>(sql: Sql, key: string): T | null => { const text = kept(sql, `note:${key}`); return text ? (JSON.parse(text) as T) : null; };
export function setNote(sql: Sql, key: string, value: unknown): void {
  if (value === null || value === undefined) sql.exec("DELETE FROM kept WHERE key = ?", `note:${key}`);
  else keep(sql, `note:${key}`, JSON.stringify(value));
}

export type NewWorld = { id: string; owner: { id: string; name: string }; name: string; about: string; kind: OwnKind; size: OwnSize };
export const FIRST_SCENE = "main";

/** A new world is private, and has one scene with a floor to stand on. Its size is in units. Made twice, it is the one made first. */
export function makeWorld(sql: Sql, input: NewWorld, now: string): OwnWorld {
  const was = getWorld(sql);
  if (was) return was;
  const world: OwnWorld = {
    id: input.id, owner: { id: input.owner.id, name: input.owner.name }, name: input.name, about: input.about, kind: input.kind, size: input.size,
    ...sizeOf(input.kind, input.size), visibility: "private", editors: [], scenes: [{ id: FIRST_SCENE, name: "Main", version: 1 }], start: FIRST_SCENE, createdAt: now, updatedAt: now,
  };
  keep(sql, sceneKey(FIRST_SCENE), JSON.stringify(emptyScene(world.kind, world.width, world.length)));
  putWorld(sql, world);
  return world;
}

export type OwnPatch = { approval?: boolean; players?: string[]; placement?: OwnWorld["placement"]; name?: string; about?: string; visibility?: "public" | "private"; editors?: string[]; start?: string };
export type Patched = { ok: true; world: OwnWorld; was: OwnWorld } | { ok: false; why: "gone" | "scene" };

export function patchWorld(sql: Sql, patch: OwnPatch, now: string): Patched {
  const was = getWorld(sql);
  if (!was) return { ok: false, why: "gone" };
  if (patch.start !== undefined && !was.scenes.some((s) => s.id === patch.start)) return { ok: false, why: "scene" };
  const world: OwnWorld = {
    ...was, ...(patch.approval !== undefined && { approval: patch.approval }), ...(patch.players && { players: patch.players }), name: patch.name ?? was.name, about: patch.about ?? was.about, visibility: patch.visibility ?? was.visibility,
    editors: patch.editors ?? was.editors, start: patch.start ?? was.start, updatedAt: now,
  };
  if (world.visibility === "private") delete world.placement;
  else if (patch.placement) world.placement = patch.placement;
  putWorld(sql, world);
  return { ok: true, world, was };
}

/** `conflict`: it was written from an older version than the one kept, which is said back. `full`: no room for another scene. */
export type Wrote = { ok: true; world: OwnWorld; version: number } | { ok: false; why: "gone" | "conflict" | "full"; version: number };

/** Saves a scene whole. A new id makes a scene. The caller has already brought the scene into line. */
export function writeScene(sql: Sql, id: string, scene: OwnScene, name: unknown, base: unknown, now: string): Wrote {
  const world = getWorld(sql);
  if (!world) return { ok: false, why: "gone", version: 0 };
  const was = world.scenes.find((s) => s.id === id);
  if (was && typeof base === "number" && base < was.version) return { ok: false, why: "conflict", version: was.version };
  if (!was && world.scenes.length >= OWN_LIMITS.scenes) return { ok: false, why: "full", version: 0 };
  const version = (was?.version ?? 0) + 1;
  const entry = { id, name: words(name, OWN_LIMITS.label) || was?.name || `Scene ${world.scenes.length + 1}`, version };
  const next: OwnWorld = { ...world, scenes: was ? world.scenes.map((s) => (s.id === id ? entry : s)) : [...world.scenes, entry], updatedAt: now };
  keep(sql, sceneKey(id), JSON.stringify(scene));
  putWorld(sql, next);
  return { ok: true, world: next, version };
}

/** A world always has a scene: the last one stays. Taking away the one a visit starts in moves the start to the first left. */
export function removeScene(sql: Sql, id: string, now: string): { ok: true; world: OwnWorld } | { ok: false; why: "gone" | "last" } {
  const world = getWorld(sql);
  if (!world || !world.scenes.some((s) => s.id === id)) return { ok: false, why: "gone" };
  if (world.scenes.length === 1) return { ok: false, why: "last" };
  const scenes = world.scenes.filter((s) => s.id !== id);
  const next: OwnWorld = { ...world, scenes, start: world.start === id ? scenes[0]!.id : world.start, updatedAt: now };
  sql.exec("DELETE FROM kept WHERE key = ?", sceneKey(id));
  putWorld(sql, next);
  return { ok: true, world: next };
}

export function wipeOwn(sql: Sql): void {
  for (const table of ["kept", "state"]) sql.exec(`DELETE FROM ${table}`);
}

export function stateAll(sql: Sql): Map<string, Held> {
  return new Map(sql.exec<{ key: string; value: string; who: string }>("SELECT key, value, who FROM state ORDER BY key").map((r) => [r.key, { value: JSON.parse(r.value) as unknown, by: r.who }]));
}

/** False when the value is not JSON, is too large, or there is no room for another key. */
export function statePut(sql: Sql, key: string, value: unknown, by: string): boolean {
  let text: string | undefined;
  try { text = JSON.stringify(value); } catch { return false; }
  if (text === undefined) return false;
  const size = bytes(text);
  if (size > OWN_LIMITS.stateValue) return false;
  const others = sql.exec<{ n: number; total: number | null }>("SELECT COUNT(*) AS n, SUM(size) AS total FROM state WHERE key != ?", key)[0];
  if ((others?.n ?? 0) >= OWN_LIMITS.stateKeys || (others?.total ?? 0) + size > STATE_BYTES) return false;
  sql.exec("INSERT OR REPLACE INTO state (key, value, who, size) VALUES (?, ?, ?, ?)", key, text, by, size);
  return true;
}
export const stateDrop = (sql: Sql, key: string): void => void sql.exec("DELETE FROM state WHERE key = ?", key);
