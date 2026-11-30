import { DatabaseSync } from "node:sqlite";
import { describe, expect, it } from "vitest";
import { OWN_LIMITS, type OwnLive } from "@egg/schema/own-world";
import { ownWorld, disownWorld, migrateAccounts, ownedWorlds } from "../src/network/accounts.ts";
import { makeAsk, patchAsk } from "../src/own/asks.ts";
import { findLives, freeSpot, GAP, LIVE_MS, livesIn, placed, staleLives, type Lived } from "../src/own/lives.ts";
import { matchOwn } from "../src/own/router.ts";
import type { Sql } from "../src/store/sql.ts";
import { dropLive, keepLive, livesOf, migrateWorld } from "../src/world/store.ts";

const db = (migrate: (sql: Sql) => void): Sql => {
  const d = new DatabaseSync(":memory:");
  const sql: Sql = { exec: (query, ...params) => d.prepare(query).all(...(params as never[])) as never[] };
  migrate(sql);
  return sql;
};
const T0 = "2026-11-30T10:00:00.000Z";
const T1 = "2026-11-30T10:05:00.000Z";
const ada = { id: "a_ada", name: "ada" };
const bob = { id: "a_bob", name: "bob" };

describe("worlds with people in them, in the shared world", () => {
  const live = (id: string, over: Partial<OwnLive> = {}): OwnLive => ({ id, name: id, about: "", owner: "ada", kind: "room", width: 60, length: 40, height: 30, people: 1, x: 0, y: 20, z: 0, ...over });
  const far = (a: { x: number; z: number }, b: { x: number; z: number }): number => Math.hypot(a.x - b.x, a.z - b.z);

  it("stands where its first visitor came from when nothing is in the way", () => {
    expect(freeSpot({ x: 100.12345, z: -50 }, [])).toEqual({ x: 100.123, z: -50 });
    expect(freeSpot({ x: 0, z: 0 }, [{ x: 40, z: 0 }])).toEqual({ x: 0, z: 0 });
  });

  it("moves to the nearest free place, a gap from every other", () => {
    const taken: { x: number; z: number }[] = [];
    for (let i = 0; i < 60; i += 1) {
      const at = freeSpot({ x: 10, z: 10 }, taken);
      for (const other of taken) expect(far(at, other)).toBeGreaterThanOrEqual(GAP - 0.02);
      taken.push(at);
    }
    // The first ring is filled before the second is begun.
    expect(taken.slice(1, 7).every((t) => Math.abs(far(t, { x: 10, z: 10 }) - GAP) < 0.01)).toBe(true);
    expect(far(taken[7]!, { x: 10, z: 10 })).toBeGreaterThan(GAP * 1.5);
  });

  it("keeps the place it was given, whatever it says later", () => {
    const lives = new Map<string, Lived>();
    const first = placed(live("one", { x: 5, z: 5 }), lives);
    lives.set("one", { live: first, seen: 0 });
    const second = placed(live("two", { x: 5, z: 5 }), lives);
    lives.set("two", { live: second, seen: 0 });
    expect(first).toMatchObject({ x: 5, z: 5 });
    expect(far(first, second)).toBeGreaterThanOrEqual(GAP - 0.02);
    const again = placed(live("two", { x: 900, y: 99, z: 900, people: 7, name: "Renamed" }), lives);
    expect(again).toMatchObject({ x: second.x, y: second.y, z: second.z, people: 7, name: "Renamed" });
  });

  it("brings what a world says of itself into line", () => {
    const odd = placed({ ...live("odd"), people: 2.6, x: NaN, y: -5, width: 1e9, kind: "castle" as never, name: "n".repeat(500) }, new Map());
    expect(odd).toMatchObject({ people: 3, x: 0, y: 0, width: 4096, kind: "room" });
    expect(odd.name).toHaveLength(OWN_LIMITS.name);
  });

  it("forgets a world that has said nothing for a minute", () => {
    const lives = new Map<string, Lived>([["old", { live: live("old"), seen: 1000 }], ["new", { live: live("new"), seen: 50_000 }]]);
    expect(staleLives(lives, 1000 + LIVE_MS)).toEqual([]);
    expect(staleLives(lives, 1001 + LIVE_MS)).toEqual(["old"]);
  });

  it("is found by its name, what it is about or whose it is, most people first", () => {
    const all = [live("a", { name: "Tea Room", people: 2 }), live("b", { name: "Chess", about: "a quiet TEA break", people: 9 }), live("c", { name: "Maze", owner: "teadrinker", people: 2 }), live("d", { name: "Races", owner: "bob" })];
    expect(findLives(all, " tea ").map((l) => l.id)).toEqual(["b", "c", "a"]);
    expect(findLives(all, "").map((l) => l.id)).toEqual(["b", "c", "a", "d"]);
    expect(findLives(all, "nothing like it")).toEqual([]);
    expect(findLives(Array.from({ length: 100 }, (_, i) => live(`w${i}`)), "")).toHaveLength(60);
  });

  it("is sent with the cells it stands in, and a little way round them", () => {
    const all = [live("in", { x: 10, z: 10 }), live("near", { x: 64 * 7 + 1, z: -64 * 5 }), live("out", { x: 64 * 8 + 1, z: 0 }), live("west", { x: -64 * 7 - 1, z: 0 })];
    expect(livesIn(all, { x0: -2, x1: 2, z0: -2, z1: 2 }).map((l) => l.id)).toEqual(["in", "near"]);
  });

  it("is kept by the shared world across a sleep", () => {
    const sql = db(migrateWorld);
    keepLive(sql, live("one", { x: 5 }), 1000);
    keepLive(sql, live("two"), 2000);
    keepLive(sql, live("one", { x: 5, people: 4 }), 3000);
    expect([...livesOf(sql)]).toEqual([["one", { live: live("one", { x: 5, people: 4 }), seen: 3000 }], ["two", { live: live("two"), seen: 2000 }]]);
    dropLive(sql, "one");
    expect([...livesOf(sql).keys()]).toEqual(["two"]);
  });
});

describe("whose worlds", () => {
  it("are kept beside what an account has published, up to a most", () => {
    const sql = db(migrateAccounts);
    const t = new Date(T0);
    expect(ownWorld(sql, ada.id, "w1", 2, t)).toBe(true);
    expect(ownWorld(sql, ada.id, "w2", 2, new Date(T1))).toBe(true);
    expect(ownWorld(sql, ada.id, "w3", 2, t)).toBe(false);
    // Saying it again for one already theirs is not a new one.
    expect(ownWorld(sql, ada.id, "w1", 2, t)).toBe(true);
    expect(ownWorld(sql, bob.id, "w9", 2, t)).toBe(true);
    expect(ownedWorlds(sql, ada.id)).toEqual(["w2", "w1"]);
    disownWorld(sql, ada.id, "w2");
    expect(ownedWorlds(sql, ada.id)).toEqual(["w1"]);
    expect(ownWorld(sql, ada.id, "w3", 2, t)).toBe(true);
  });
});

describe("what a request says", () => {
  it("names its route, and the world and scene in its address", () => {
    const id = "abcdefgh234567ab";
    expect(matchOwn("GET", `/w/${id}`)).toEqual({ name: "ownPage", params: { world: id } });
    expect(matchOwn("GET", "/worlds")).toEqual({ name: "ownList", params: {} });
    expect(matchOwn("GET", "/worlds/mine")).toEqual({ name: "ownMine", params: {} });
    expect(matchOwn("post", "/worlds/")).toEqual({ name: "ownMake", params: {} });
    expect(matchOwn("GET", `/worlds/${id}`)).toEqual({ name: "ownGet", params: { world: id } });
    expect(matchOwn("PATCH", `/worlds/${id}`)?.name).toBe("ownPatch");
    expect(matchOwn("DELETE", `/worlds/${id}`)?.name).toBe("ownRemove");
    expect(matchOwn("GET", `/worlds/${id}/scenes/main`)).toEqual({ name: "sceneGet", params: { world: id, scene: "main" } });
    expect(matchOwn("PUT", `/worlds/${id}/scenes/level-2`)?.name).toBe("scenePut");
    expect(matchOwn("DELETE", `/worlds/${id}/scenes/level-2`)?.name).toBe("sceneRemove");
    expect(matchOwn("GET", `/worlds/${id}/socket`)).toEqual({ name: "ownSocket", params: { world: id } });
    for (const [method, path] of [["GET", "/world"], ["GET", "/sites"], ["PUT", "/worlds"], ["GET", `/worlds/${id}/scenes`], ["GET", `/w/${id}/more`]]) expect(matchOwn(method!, path!)).toBeNull();
  });

  it("reads a new world: a name, a kind, a size", () => {
    expect(makeAsk({ name: "  Tea   room ", about: "Come in", kind: "room", size: "small" })).toEqual({ name: "Tea room", about: "Come in", kind: "room", size: "small" });
    expect(makeAsk({ name: "x".repeat(200), kind: "field" })).toMatchObject({ about: "", kind: "field", size: "small" });
    expect(makeAsk({ name: "Den" })).toEqual({ name: "Den", about: "", kind: "room", size: "small" });
    expect(makeAsk({ name: "Den", size: "large" })).toMatchObject({ kind: "room", size: "large" });
    expect(makeAsk({ name: "x".repeat(200), kind: "field" })!.name).toHaveLength(OWN_LIMITS.name);
    for (const bad of [null, {}, { name: "", kind: "room" }, { name: "a", kind: "castle" }, { name: "a", kind: "room", size: "huge" }, { name: 5, kind: "room" }, { name: "a", kind: 5 }]) expect(makeAsk(bad)).toBeNull();
  });

  it("reads a change: only what was written, and nothing it does not understand", () => {
    expect(patchAsk({})).toEqual({});
    expect(patchAsk({ name: " New ", about: "", visibility: "public", editors: ["Bob", "bob", " cy-1 "], start: "level-2", owner: "eve" })).toEqual({ name: "New", about: "", visibility: "public", editors: ["bob", "cy-1"], start: "level-2" });
    for (const bad of [null, { name: "" }, { name: 5 }, { about: 5 }, { visibility: "secret" }, { editors: "bob" }, { editors: ["no spaces allowed"] }, { editors: Array.from({ length: 51 }, (_, i) => `name${i}`) }, { start: "Not A Slug" }]) expect(patchAsk(bad)).toBeNull();
  });
});
