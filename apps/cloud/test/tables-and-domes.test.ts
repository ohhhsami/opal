import { DatabaseSync } from "node:sqlite";
import { describe, expect, it } from "vitest";
import * as Y from "yjs";
import { roomKeyOf } from "@egg/schema";
import { OWN_MINI, type OwnLive, type OwnMini, type OwnScene } from "@egg/schema/own-world";
import type { WorldTell } from "@egg/schema/world";
import { countAt } from "../src/network/presence.ts";
import { addUpdate, compact, migrateSite, seatAt, TABLE_IDLE_MS, TABLES_MOST, tablesOf, updateCount, updates, wipe } from "../src/network/site-store.ts";
import { bandOf, nearest, seenLive, tidyMini } from "../src/own/lives.ts";
import { dotsOf, miniKey, miniOf } from "../src/own/mini.ts";
import { emptyScene, normaliseScene } from "../src/own/normalise.ts";
import type { Sql } from "../src/store/sql.ts";
import { Room } from "../src/world/room.ts";
import { dropLive, keepLive, keepMini, migrateWorld, miniKeyOf, miniOfLive } from "../src/world/store.ts";

const db = (migrate: (sql: Sql) => void): Sql => {
  const d = new DatabaseSync(":memory:");
  const sql: Sql = { exec: (query, ...params) => d.prepare(query).all(...(params as never[])) as never[] };
  migrate(sql);
  return sql;
};
const read = (all: Uint8Array[]): Record<string, unknown> => {
  const doc = new Y.Doc();
  for (const u of all) Y.applyUpdate(doc, u);
  return doc.getMap("state").toJSON();
};
const write = (key: string, value: unknown): Uint8Array => {
  const doc = new Y.Doc();
  doc.getMap("state").set(key, value);
  return Y.encodeStateAsUpdate(doc);
};

describe("a table of its own for each share of a game", () => {
  it("names a table by 8 to 40 safe characters, and nothing else", () => {
    expect(roomKeyOf(null)).toBe("");
    expect(roomKeyOf("")).toBe("");
    expect(roomKeyOf("sh_abcdefghij")).toBe("sh_abcdefghij");
    expect(roomKeyOf("short")).toBeNull();
    expect(roomKeyOf("a".repeat(41))).toBeNull();
    expect(roomKeyOf("has space in it")).toBeNull();
    expect(roomKeyOf("../../etc/passwd")).toBeNull();
  });

  it("keeps each table's state apart from the others and from the room everyone shares", () => {
    const sql = db(migrateSite);
    addUpdate(sql, write("board", "everyone"));
    addUpdate(sql, write("board", "first table"), "sh_table_one");
    addUpdate(sql, write("turn", "x"), "sh_table_one");
    addUpdate(sql, write("board", "second table"), "sh_table_two");
    expect(read(updates(sql))).toEqual({ board: "everyone" });
    expect(read(updates(sql, "sh_table_one"))).toEqual({ board: "first table", turn: "x" });
    expect(read(updates(sql, "sh_table_two"))).toEqual({ board: "second table" });
    expect([updateCount(sql), updateCount(sql, "sh_table_one"), updateCount(sql, "sh_table_two"), updateCount(sql, "sh_nobody_yet")]).toEqual([1, 2, 1, 0]);
  });

  it("folds one table's updates into one without touching another's", () => {
    const sql = db(migrateSite);
    for (let i = 0; i < 5; i += 1) addUpdate(sql, write(`k${i}`, i), "sh_table_one");
    addUpdate(sql, write("a", 1), "sh_table_two");
    addUpdate(sql, write("b", 2), "sh_table_two");
    addUpdate(sql, write("mine", true));
    compact(sql, "sh_table_one");
    expect(updateCount(sql, "sh_table_one")).toBe(1);
    expect(Object.keys(read(updates(sql, "sh_table_one")))).toHaveLength(5);
    expect(updateCount(sql, "sh_table_two")).toBe(2);
    expect(read(updates(sql))).toEqual({ mine: true });
  });

  it("clears a table left idle for a day with nobody at it, and keeps one someone is at", () => {
    const sql = db(migrateSite);
    const t0 = 1_000_000_000;
    expect(seatAt(sql, "sh_old_empty", t0, new Set())).toBe(true);
    expect(seatAt(sql, "sh_old_in_use", t0, new Set())).toBe(true);
    addUpdate(sql, write("a", 1), "sh_old_empty");
    addUpdate(sql, write("a", 1), "sh_old_in_use");
    expect(seatAt(sql, "sh_new_table", t0 + TABLE_IDLE_MS + 1, new Set(["sh_old_in_use"]))).toBe(true);
    expect(tablesOf(sql)).toEqual(["sh_new_table", "sh_old_in_use"]);
    expect(updateCount(sql, "sh_old_empty")).toBe(0);
    expect(updateCount(sql, "sh_old_in_use")).toBe(1);
  });

  it("opens no more tables than a thing may keep, and still seats people at the ones there are", () => {
    const sql = db(migrateSite);
    for (let i = 0; i < TABLES_MOST; i += 1) expect(seatAt(sql, `sh_table_${String(i).padStart(4, "0")}`, 5000, new Set())).toBe(true);
    expect(seatAt(sql, "sh_one_too_many", 5000, new Set())).toBe(false);
    expect(seatAt(sql, "sh_table_0007", 6000, new Set())).toBe(true);
    wipe(sql);
    expect(tablesOf(sql)).toEqual([]);
  });

  it("counts the people at one table: an account once, a guest once a tab, away or not", () => {
    const ada = { id: "a1", name: "ada" };
    const peers = [
      { account: ada, room: "sh_table_one" }, { account: ada, room: "sh_table_one", away: true }, { account: null, room: "sh_table_one" },
      { account: { id: "a2", name: "bo" }, room: "sh_table_two" }, { account: { id: "a3", name: "cy" } }, null,
    ];
    expect(countAt(peers, "sh_table_one")).toBe(2);
    expect(countAt(peers, "sh_table_two")).toBe(1);
    expect(countAt(peers, "")).toBe(1);
    expect(countAt(peers, "sh_nobody_here")).toBe(0);
  });
});

describe("a game above its host says how many are at its table", () => {
  function room() {
    const told: { to: string; m: WorldTell }[] = [];
    let n = 0;
    const r = new Room({ tell: (to, m) => told.push({ to, m }), now: () => 1_000_000, id: () => `x${(n += 1)}`, thing: (id) => (id === "game1" ? { id, title: "Chess", thumb: "t1" } : null) });
    const come = (id: string, x: number) => { r.enter(id, id, false); r.receive(id, { type: "here", x, y: 20, z: 0, heading: 0, moving: false }); };
    const shares = (to: string) => told.filter((t) => t.to === to && t.m.type === "share").map((t) => (t.m as Extract<WorldTell, { type: "share" }>).share);
    return { r, told, come, shares };
  }

  it("starts with nobody at it, and tells everyone when the count changes", () => {
    const w = room();
    w.come("ada", 0);
    w.come("bob", 900);
    w.r.receive("ada", { type: "share:start", kind: "game", thing: "game1", video: false, audio: false });
    const share = w.shares("bob").at(-1)!;
    expect(share).toMatchObject({ kind: "game", seated: 0, thing: { id: "game1" } });
    w.r.seated(share.id, "game1", 2);
    expect(w.shares("bob").at(-1)).toMatchObject({ id: share.id, seated: 2 });
    const before = w.told.length;
    w.r.seated(share.id, "game1", 2);
    expect(w.told.length).toBe(before);
  });

  it("does not hear a table of another thing, of a share that ended, or of a share that is no game", () => {
    const w = room();
    w.come("ada", 0);
    w.come("bob", 900);
    w.r.receive("ada", { type: "share:start", kind: "game", thing: "game1", video: false, audio: false });
    w.r.receive("bob", { type: "share:start", kind: "screen", video: true, audio: false });
    const game = w.shares("bob").find((s) => s.kind === "game")!;
    const screen = w.shares("ada").find((s) => s.kind === "screen")!;
    const before = w.told.length;
    w.r.seated(game.id, "another-thing", 3);
    w.r.seated(screen.id, "game1", 3);
    w.r.seated("sh_gone", "game1", 3);
    expect(w.told.length).toBe(before);
    expect(screen.seated).toBeUndefined();
  });

  it("drops a pending game lookup if its host leaves before the answer", async () => {
    let resolve!: (game: { id: string; title: string; thumb: string }) => void;
    const r = new Room({ tell: () => undefined, now: Date.now, id: () => "table",
      thing: () => new Promise(done => { resolve = done; }) });
    r.enter("ada", "Ada", false);
    r.receive("ada", { type: "here", x: 0, y: 0, z: 0, heading: 0, moving: false });
    const pending = r.receive("ada", { type: "share:start", kind: "game", thing: "game1", video: false, audio: false });
    r.leave("ada");
    resolve({ id: "game1", title: "Chess", thumb: "" });
    await pending;
    expect(r.shares.size).toBe(0);
  });

  it("only a published game can start a table", () => {
    const w = room();
    w.come("ada", 0);
    w.r.receive("ada", { type: "share:start", kind: "game", thing: "missing", video: false, audio: false });
    expect(w.told.filter((t) => t.m.type === "refused").map((t) => t.m)).toEqual([{ type: "refused", what: "share", message: "Publish it for everyone first" }]);
    expect(w.r.shares.size).toBe(0);
    // Everything else is shared there as anywhere.
    w.r.receive("ada", { type: "share:start", kind: "screen", video: true, audio: false });
    expect(w.r.shares.size).toBe(1);
  });
});

describe("what a dome shows of the world inside it", () => {
  const scene = (over: Record<string, unknown>): OwnScene => normaliseScene({ ...emptyScene("room", 60, 40), ...over }).scene;
  const live = (id: string, over: Partial<OwnLive> = {}): OwnLive => ({ id, name: id, about: "", owner: "ada", kind: "room", width: 60, length: 40, height: 30, people: 1, x: 0, y: 20, z: 0, ...over });

  it("is the start scene's blocks in their colours, the nearest the middle first", () => {
    const blocks = Array.from({ length: 200 }, (_, i) => ({ id: `b${i}`, at: [i * 5, 2.5, 0], size: [5, 5, 5], material: { color: i === 0 ? "#FF0000" : "#00ff00" } }));
    const mini = miniOf("w.main.3", scene({ blocks: [...blocks].reverse() }));
    expect(mini.key).toBe("w.main.3");
    expect(mini.blocks).toHaveLength(OWN_MINI.blocks);
    expect(mini.blocks[0]).toEqual({ at: [0, 2.5, 0], size: [5, 5, 5], color: "#ff0000" });
    expect(Math.max(...mini.blocks.map((b) => b.at[0]))).toBe((OWN_MINI.blocks - 1) * 5);
  });

  it("leaves out what is hidden, keeps the largest shapes, and shows screens as panels", () => {
    const mini = miniOf("k", scene({
      blocks: [{ id: "seen", at: [0, 0, 0], size: [5, 5, 5] }, { id: "unseen", at: [5, 0, 0], size: [5, 5, 5], hidden: true }],
      shapes: Array.from({ length: 30 }, (_, i) => ({ id: `s${i}`, shape: "sphere", at: [0, 5, 0], size: [i + 1, i + 1, i + 1] })),
      screens: [{ id: "tv", at: [1, 6, -18], size: [16, 9, 0.2], turn: [0, 1.5708, 0], html: "<p>hello</p>" }],
    }));
    expect(mini.blocks).toHaveLength(1);
    expect(mini.shapes).toHaveLength(OWN_MINI.shapes);
    expect(mini.shapes[0]).toMatchObject({ shape: "sphere", size: [30, 30, 30] });
    expect(mini.screens).toEqual([{ at: [1, 6, -18], size: [16, 9, 0.2], turn: 1.57 }]);
    expect(JSON.stringify(mini)).not.toContain("hello");
  });

  it("names one scene at one version", () => {
    expect(miniKey("w1", "main", 4)).toBe("w1.main.4");
    expect(miniKey("w1", "main", 5)).not.toBe(miniKey("w1", "main", 4));
  });

  it("puts a dot where each signed-in person is, and none for a guest or someone not yet anywhere", () => {
    expect(dotsOf([
      { x: 1.234, y: 0, z: -3.456, here: true, guest: false }, { x: 9, y: 9, z: 9, here: true, guest: true }, { x: 5, y: 5, z: 5, here: false, guest: false },
    ])).toEqual([[1.23, 0, -3.46]]);
    expect(dotsOf(Array.from({ length: 90 }, () => ({ x: 0, y: 0, z: 0, here: true, guest: false })))).toHaveLength(OWN_MINI.dots);
  });

  it("sends a viewer what is inside only when they are near", () => {
    const mini: OwnMini = { key: "w.main.1", blocks: [{ at: [0, 0, 0], size: [5, 5, 5], color: "#ffffff" }], shapes: [], screens: [] };
    const here = live("w", { x: 100, y: 20, z: 0 });
    expect(bandOf(here, null)).toBe("far");
    expect(bandOf(here, { x: 100 + OWN_MINI.near, y: 20, z: 0 })).toBe("near");
    expect(bandOf(here, { x: 100 + OWN_MINI.near + 1, y: 20, z: 0 })).toBe("far");
    const far = seenLive(here, { x: 900, y: 20, z: 0 }, mini, new Set(), [[1, 2, 3]]);
    expect(far).toMatchObject({ id: "w", band: "far", mini: null, miniKey: "", dots: [] });
    const near = seenLive(here, { x: 110, y: 20, z: 0 }, mini, new Set(), [[1, 2, 3]]);
    expect(near).toMatchObject({ band: "near", miniKey: "w.main.1", mini, dots: [[1, 2, 3]] });
    // A page that holds the miniature is sent its key and the people, not the miniature again.
    const held = seenLive(here, { x: 110, y: 20, z: 0 }, mini, new Set(["w.main.1"]), [[1, 2, 3]]);
    expect(held).toMatchObject({ band: "near", miniKey: "w.main.1", mini: null, dots: [[1, 2, 3]] });
  });

  it("asks after the people of only the few worlds a viewer is nearest", () => {
    const lives = [live("far", { x: 500 }), live("b", { x: 40 }), live("a", { x: 10 }), live("c", { x: 90 })];
    expect(nearest(lives, { x: 0, y: 20, z: 0 }, 2).map((l) => l.id)).toEqual(["a", "b"]);
    expect(nearest(lives, null, 2)).toEqual([]);
  });

  it("is kept beside the live world, and goes when the world does", () => {
    const sql = db(migrateWorld);
    const mini: OwnMini = { key: "w.main.2", blocks: Array.from({ length: 300 }, () => ({ at: [0, 0, 0], size: [5, 5, 5], color: "#ffffff" })), shapes: [], screens: [] };
    expect(tidyMini(mini).blocks).toHaveLength(OWN_MINI.blocks);
    keepLive(sql, live("w"), 1);
    keepMini(sql, "w", tidyMini(mini));
    expect(miniKeyOf(sql, "w")).toBe("w.main.2");
    expect(miniOfLive(sql, "w")?.blocks).toHaveLength(OWN_MINI.blocks);
    keepMini(sql, "w", { ...tidyMini(mini), key: "w.main.3" });
    expect(miniKeyOf(sql, "w")).toBe("w.main.3");
    dropLive(sql, "w");
    expect(miniOfLive(sql, "w")).toBeNull();
    expect(miniKeyOf(sql, "w")).toBe("");
  });
});
