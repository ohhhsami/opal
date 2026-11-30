import { DatabaseSync } from "node:sqlite";
import { describe, expect, it } from "vitest";
import { OWN_KINDS, OWN_LIMITS, OWN_SIZES, RULE_DOS } from "@egg/schema/own-world";
import { cleanHtml, plainState } from "../src/own/clean.ts";
import { emptyScene, normaliseScene, sceneBytes, sizeOf } from "../src/own/normalise.ts";
import { leaving, mayDrop, mayPut, mayReset, newBudget, orphans, resetKeys, roleIn, spend, type Held } from "../src/own/state.ts";
import { getScene, getWorld, makeWorld, migrateOwn, noteOf, patchWorld, removeScene, setNote, STATE_BYTES, stateAll, stateDrop, statePut, wipeOwn, writeScene } from "../src/own/store.ts";
import type { Sql } from "../src/store/sql.ts";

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

describe("a scene brought into line", () => {
  it("gives every part its defaults, and an empty scene from nothing", () => {
    const { scene, problems, refused } = normaliseScene(null);
    expect(scene).toEqual({ settings: { gravity: -9.8, sky: "blank", light: "even", view: "third", startOnReady: true }, blocks: [], shapes: [], screens: [], texts: [], spawns: [], zones: [], effects: [], rules: [] });
    expect(problems).toEqual([]);
    expect(refused).toBe(false);
    const made = normaliseScene({ blocks: [{}], shapes: [{}, { shape: "panel" }], screens: [{}], texts: [{}], spawns: [{}], zones: [{}], effects: [{}] }).scene;
    expect(made.blocks[0]).toEqual({ id: "block-1", at: [0, 0, 0], size: [5, 5, 5], material: { color: "#d8ecff", texture: "none", glow: 0 }, hidden: false });
    expect(made.shapes[0]).toMatchObject({ id: "shape-1", shape: "box", at: [0, 1, 0], turn: [0, 0, 0], size: [1, 1, 1], solid: true, carries: false, facing: "fixed", hidden: false });
    expect(made.shapes[1]).toMatchObject({ id: "shape-2", shape: "panel", size: [4, 2.25, 0.1], solid: false });
    expect(made.screens[0]).toEqual({ id: "screen-1", at: [0, 2, 0], turn: [0, 0, 0], size: [4, 2.25, 0.2], html: "", state: {}, facing: "fixed" });
    expect(made.texts[0]).toMatchObject({ id: "text-1", value: "Text 1", size: 1, color: "#24336d" });
    expect(made.spawns[0]).toEqual({ id: "spawn-1", label: "Player 1", at: [0, 4.5, 0], turn: 0, scale: 5, color: "#ff9548", jump: false, view: "third" });
    expect(made.zones[0]).toEqual({ id: "zone-1", label: "Zone 1", at: [0, 0.5, 0], size: [2, 2, 2] });
    expect(made.effects[0]).toEqual({ id: "effect-1", effect: "sparkles", target: "", color: "#ff4fa8", on: true });
  });

  it("brings numbers into range, lower-cases colours and drops what it does not know", () => {
    const { scene } = normaliseScene({
      settings: { gravity: -90, sky: "storm", light: "dim", view: "top", startOnReady: false, extra: 1 },
      blocks: [{ at: [9999, -9999, 1.23456789], size: { x: 0, y: 5000, z: "7" }, material: { color: "#AABBCC", texture: "lava", glow: 99 }, hidden: true, wobble: 3 }],
      shapes: [{ shape: "ball", turn: [100, -100, 1.23456789], facing: "upright_billboard", carries: "yes", material: { color: "red", texture: "glass" } }],
      texts: [{ value: "  hello \n world  ", size: 100 }, { text: "x".repeat(400), size: -1 }],
      spawns: [{ scale: 100, turn: 50, jump: true, label: "L".repeat(200) }, { scale: 0 }],
    });
    expect(scene.settings).toEqual({ gravity: -40, sky: "blank", light: "dim", view: "top", startOnReady: false });
    expect(scene.blocks[0]).toEqual({ id: "block-1", at: [4096, -4096, 1.2346], size: [0.1, 1024, 7], material: { color: "#aabbcc", texture: "none", glow: 8 }, hidden: true });
    expect(scene.shapes[0]).toMatchObject({ shape: "box", turn: [6.283185, -6.283185, 1.234568], facing: "upright", carries: false, material: { color: "#7ed7ff", texture: "glass", glow: 0 } });
    expect(scene.texts.map((t) => [t.value.length, t.size])).toEqual([[11, 8], [OWN_LIMITS.text, 0.2]]);
    expect(scene.texts[0]!.value).toBe("hello world");
    expect(scene.spawns[0]).toMatchObject({ scale: 12, turn: 6.283185, jump: true, view: "top" });
    expect(scene.spawns[0]!.label).toHaveLength(OWN_LIMITS.label);
    expect(scene.spawns[1]!.scale).toBe(0.25);
  });

  it("cuts a list to its most and says so", () => {
    const { scene, problems, refused } = normaliseScene({ spawns: Array.from({ length: 11 }, () => ({})), zones: [{}, 7, "x"] });
    expect(scene.spawns).toHaveLength(OWN_LIMITS.spawns);
    expect(scene.zones).toHaveLength(1);
    expect(problems.map((p) => p.where)).toEqual(["spawns", "zones[1]", "zones[2]"]);
    expect(problems[0]!.message).toContain("11");
    expect(refused).toBe(false);
  });

  it("keeps a safe id, names the rest by kind and place, and never keeps two the same", () => {
    const { scene, problems } = normaliseScene({
      blocks: [{ id: "floor" }, { id: "Floor One" }, {}, { id: "floor" }, { id: "floor" }, { id: "x".repeat(49) }],
      shapes: [{ id: "floor" }, { id: "block-3" }],
    });
    expect(scene.blocks.map((b) => b.id)).toEqual(["floor", "block-2", "block-3", "floor-2", "floor-3", "block-6"]);
    expect(scene.shapes.map((s) => s.id)).toEqual(["floor-4", "block-3-2"]);
    // A missing id is not a problem; one that was written and changed is.
    expect(problems.map((p) => p.where)).toEqual(["blocks[1].id", "blocks[3].id", "blocks[4].id", "blocks[5].id", "shapes[0].id", "shapes[1].id"]);
    expect(problems[0]).toEqual({ where: "blocks[1].id", message: "Named block-2" });
  });

  it("is the same when it is brought into line a second time", () => {
    const once = normaliseScene({
      blocks: [{ id: "a" }, { id: "a" }, { id: "Bad Id" }], shapes: [{ id: "door", shape: "cone" }], screens: [{ html: "<p onclick='x()'>hi</p>", state: { n: 1 } }],
      effects: [{ target: "Bad Id" }], rules: [{ when: "zone_enter", do: "move_platform", from: "nowhere", to: "door", delta: [0, 5, 0] }, { when: "key_press", key: "E", do: "toggle_effect" }],
    });
    const twice = normaliseScene(once.scene);
    expect(twice.scene).toEqual(once.scene);
    expect(twice.problems).toEqual([]);
  });

  it("follows a renamed thing from the rules and effects that point at it", () => {
    const { scene } = normaliseScene({
      shapes: [{ id: "Lift 1" }], zones: [{ id: "pad" }], effects: [{ target: "Lift 1" }, { target: "Not There" }],
      rules: [{ when: "zone_enter", do: "move_platform", from: "pad", to: "Lift 1" }, { when: "scene_start", do: "switch_scene", to: "level-2" }, { when: "timer", do: "set_text", to: "No Such Thing" }],
    });
    expect(scene.effects.map((e) => e.target)).toEqual(["shape-1", ""]);
    expect(scene.rules.map((r) => [r.from, r.to])).toEqual([["pad", "shape-1"], [null, "level-2"], [null, null]]);
  });

  it("keeps of a rule only what its do reads, each in range", () => {
    const rule = (o: object) => normaliseScene({ rules: [{ when: "timer", ...o }] }).scene.rules[0]!;
    expect(rule({ do: "push", force: [1, 99999, 3], text: "no", afterMs: 9e9, key: "Q" })).toEqual({ id: "rule-1", when: "timer", do: "push", from: null, to: null, key: "q", afterMs: 600_000, force: [1, 4096, 3] });
    expect(rule({ do: "move_platform" })).toMatchObject({ delta: [0, 0, 0], ms: 3000, loop: "pingpong", afterMs: 0, key: null });
    expect(rule({ do: "move_platform", delta: { x: 1, y: 2, z: 3 }, ms: 0.2, loop: "loop", afterMs: 12.6 })).toMatchObject({ delta: [1, 2, 3], ms: 1, loop: "loop", afterMs: 13 });
    expect(rule({ do: "set_material", material: { color: "#FF0000", texture: "nope", glow: 20, shine: 1 } }).material).toEqual({ color: "#ff0000", glow: 8 });
    expect(rule({ do: "set_visible" }).visible).toBe(true);
    expect("on" in rule({ do: "toggle_effect" })).toBe(false);
    expect(rule({ do: "toggle_effect", on: false }).on).toBe(false);
    expect(rule({ do: "set_text", text: "t".repeat(500) }).text).toHaveLength(OWN_LIMITS.text);
    expect(rule({ do: "set_screen_state", path: "score.left", value: { n: [1, Infinity] } })).toMatchObject({ path: "score.left", value: { n: [1, null] } });
    expect(rule({ do: "teleport" }).at).toEqual([0, 4.5, 0]);
    for (const name of RULE_DOS) expect(rule({ do: name }).do).toBe(name);
  });

  it("refuses an unknown when or do, said by its place, and keeps the rest", () => {
    const { scene, problems, refused } = normaliseScene({ rules: [{ when: "timer", do: "push" }, { when: "full_moon", do: "push" }, { when: "timer", do: "explode" }, { do: "nothing" }] });
    expect(refused).toBe(true);
    expect(scene.rules.map((r) => r.id)).toEqual(["rule-1"]);
    expect(problems.map((p) => p.where)).toEqual(["rules[1].when", "rules[2].do", "rules[3].when", "rules[3].do"]);
    expect(problems[0]!.message).toContain("Rule 2");
    expect(problems[0]!.message).toContain("full_moon");
    expect(problems[0]!.message).toContain("zone_enter");
  });

  it("still says which rule is wrong when a scene has a great many other problems", () => {
    const { problems, refused } = normaliseScene({ blocks: Array.from({ length: 200 }, () => ({ id: "Same Bad Id" })), rules: [{ when: "never", do: "push" }] });
    expect(refused).toBe(true);
    expect(problems.length).toBeLessThan(70);
    expect(problems[problems.length - 1]!.where).toBe("rules[0].when");
  });

  it("makes a new world somewhere to stand", () => {
    expect(sizeOf("room", "medium")).toEqual({ width: 60, length: 40, height: 30 });
    expect(sizeOf("field", "large")).toEqual({ width: 320, length: 320, height: 60 });
    // A world's size is in units, as its scene is. The floor reaches the edges, its top at height 0.
    const scene = emptyScene("field", 120, 120);
    expect(scene.blocks).toEqual([{ id: "floor", at: [0, -2.5, 0], size: [120, 5, 120], material: { color: "#d2f2c4", texture: "grass", glow: 0 }, hidden: false }]);
    expect(scene.spawns).toHaveLength(1);
    // The body's middle is half its height above the floor: it stands on it, in the middle of the world.
    expect(scene.spawns[0]).toMatchObject({ at: [0, 4.5, 0], scale: 5, view: "third" });
    expect(emptyScene("room", 40, 30).blocks[0]).toMatchObject({ at: [0, -2.5, 0], size: [40, 5, 30] });
    expect(scene.settings.sky).toBe("day");
    expect(emptyScene("board", 40, 40).spawns[0]!.view).toBe("top");
    expect(normaliseScene(scene)).toEqual({ scene, problems: [], refused: false });
    expect(sceneBytes(scene)).toBeLessThan(1000);
  });

  it("lays the floor of every kind and size to the world's edges, one block thick with its top at height 0", () => {
    for (const kind of OWN_KINDS) {
      for (const size of OWN_SIZES) {
        const { width, length, height } = sizeOf(kind, size);
        const { blocks, spawns } = emptyScene(kind, width, length);
        expect(blocks).toHaveLength(1);
        const floor = blocks[0]!;
        expect(floor).toMatchObject({ id: "floor", at: [0, -2.5, 0], size: [width, 5, length] });
        // Its edges are the world's: x from -width / 2 to width / 2, z from -length / 2 to length / 2, and nothing of it above y 0.
        expect([floor.at[0] - floor.size[0] / 2, floor.at[0] + floor.size[0] / 2, floor.at[2] - floor.size[2] / 2, floor.at[2] + floor.size[2] / 2, floor.at[1] + floor.size[1] / 2]).toEqual([-width / 2, width / 2, -length / 2, length / 2, 0]);
        // The first body stands on it in the middle: 9 high, so its middle is 4.5 up, and it fits under the world's top.
        expect(spawns[0]).toMatchObject({ at: [0, 4.5, 0], scale: 5 });
        expect(height).toBeGreaterThanOrEqual(9);
      }
    }
  });
});

describe("a screen's page", () => {
  it("has nothing in it that runs or brings another page in", () => {
    expect(cleanHtml(`<style>p{color:red}</style><p>Score {{state.score}}</p><img src="a.png">`)).toBe(`<style>p{color:red}</style><p>Score {{state.score}}</p><img src="a.png">`);
    expect(cleanHtml(`<p>a</p><script>alert(1)</script><p>b</p><SCRIPT src=x></SCRIPT >`)).toBe("<p>a</p><p>b</p>");
    expect(cleanHtml(`<p>a</p><script>never closed`)).toBe("<p>a</p>never closed");
    expect(cleanHtml(`<iframe src="x"></iframe><object data=x></object><embed src=x><link rel=stylesheet href=x><meta http-equiv=refresh><base href=x>ok`)).toBe("ok");
    expect(cleanHtml(`<img src=x onerror="alert(1)" alt="a"><div onclick='go()' class="b" onmouseover=go()>x</div><svg/onload=alert(1)>`)).toBe(`<img src=x alt="a"><div class="b">x</div><svg/>`);
    expect(cleanHtml(`<a href="JavaScript:alert(1)">x</a><a href="java script:">y</a>`)).toBe(`<a href="alert(1)">x</a><a href="java script:">y</a>`);
  });

  it("is cleaned until taking a piece out no longer makes a new one", () => {
    expect(cleanHtml(`<scr<script></script>ipt>alert(1)</scr<script></script>ipt>`)).toBe("alert(1)");
    expect(cleanHtml(`<a href="java<script></script>script:alert(1)">x</a>`)).toBe(`<a href="alert(1)">x</a>`);
    expect(cleanHtml(`<img o<iframe>nerror=alert(1)>`)).not.toMatch(/onerror/i);
    const deep = `${"<scr".repeat(40)}<script></script>${"ipt>".repeat(40)}alert(1)`;
    expect(cleanHtml(deep)).not.toMatch(/[<>]/);
  });

  it("is cut to its most, and is nothing when it is not text", () => {
    expect(cleanHtml("x".repeat(OWN_LIMITS.html + 500))).toHaveLength(OWN_LIMITS.html);
    expect(cleanHtml({ html: "<p>" })).toBe("");
    expect(normaliseScene({ screens: [{ html: "<b onclick=x>hi</b><script>1</script>" }] }).scene.screens[0]!.html).toBe("<b>hi</b>");
  });

  it("keeps its state as plain JSON: five deep, strings and lists cut", () => {
    const state = plainState({
      text: "s".repeat(3000), list: Array.from({ length: 100 }, (_, i) => i), n: NaN, yes: true, none: null, fn: () => 1,
      a: { b: { c: { d: { e: { f: 1 } } } } }, ["k".repeat(100)]: 1,
    });
    expect((state.text as string).length).toBe(2000);
    expect(state.list).toHaveLength(64);
    expect(state).toMatchObject({ n: null, yes: true, none: null, fn: null, a: { b: { c: { d: { e: null } } } } });
    expect(Object.keys(state)).toContain("k".repeat(64));
    expect(Object.keys(plainState(Object.fromEntries(Array.from({ length: 100 }, (_, i) => [`k${i}`, i]))))).toHaveLength(64);
    expect(plainState(JSON.parse(`{"__proto__":{"x":1},"constructor":1,"ok":2}`))).toEqual({ ok: 2 });
    expect(plainState([1, 2])).toEqual({});
    expect(plainState("x")).toEqual({});
  });
});

describe("what a world keeps", () => {
  const made = () => {
    const sql = db(migrateOwn);
    const world = makeWorld(sql, { id: "w".repeat(16), owner: ada, name: "Tea room", about: "Come in", kind: "room", size: "small" }, T0);
    return { sql, world };
  };

  it("is made private, with one scene to stand in, once", () => {
    const { sql, world } = made();
    expect(world).toMatchObject({ owner: ada, name: "Tea room", kind: "room", size: "small", width: 40, length: 30, height: 20, visibility: "private", editors: [], start: "main", createdAt: T0 });
    expect(world.scenes).toEqual([{ id: "main", name: "Main", version: 1 }]);
    expect(getScene(sql, "main")!.blocks[0]).toMatchObject({ at: [0, -2.5, 0], size: [40, 5, 30] });
    expect(makeWorld(sql, { id: "other", owner: bob, name: "Not this", about: "", kind: "field", size: "large" }, T1)).toEqual(world);
    expect(getWorld(sql)).toEqual(world);
  });

  it("keeps a large scene whole, in pieces", () => {
    const { sql } = made();
    const { scene } = normaliseScene({
      blocks: Array.from({ length: OWN_LIMITS.blocks }, (_, i) => ({ at: [i, 0, 0] })),
      screens: Array.from({ length: 30 }, () => ({ html: `<p>${"é".repeat(40_000)}</p>` })),
    });
    expect(sceneBytes(scene)).toBeGreaterThan(1_500_000);
    const wrote = writeScene(sql, "main", scene, undefined, 1, T1);
    expect(wrote).toMatchObject({ ok: true, version: 2 });
    expect(sql.exec<{ n: number }>("SELECT COUNT(*) AS n FROM kept WHERE key = 'scene:main'")[0]!.n).toBeGreaterThan(3);
    expect(getScene(sql, "main")).toEqual(scene);
  });

  it("counts a scene's versions, and refuses a save made from an older one", () => {
    const { sql } = made();
    const scene = emptyScene("room", 40, 30);
    expect(writeScene(sql, "main", scene, "Lobby", 1, T1)).toMatchObject({ ok: true, version: 2 });
    expect(getWorld(sql)).toMatchObject({ scenes: [{ id: "main", name: "Lobby", version: 2 }], updatedAt: T1 });
    expect(writeScene(sql, "main", scene, undefined, 1, T1)).toEqual({ ok: false, why: "conflict", version: 2 });
    expect(getWorld(sql)!.scenes[0]!.version).toBe(2);
    // With no base said, the last save wins.
    expect(writeScene(sql, "main", scene, undefined, undefined, T1)).toMatchObject({ ok: true, version: 3 });
    expect(getWorld(sql)!.scenes[0]!.name).toBe("Lobby");
  });

  it("makes a scene from a new id, up to its most, and never takes the last away", () => {
    const { sql } = made();
    const scene = emptyScene("room", 40, 30);
    expect(removeScene(sql, "main", T1)).toEqual({ ok: false, why: "last" });
    expect(writeScene(sql, "level-2", scene, "", 5, T1)).toMatchObject({ ok: true, version: 1 });
    expect(getWorld(sql)!.scenes[1]).toEqual({ id: "level-2", name: "Scene 2", version: 1 });
    for (let i = 3; i <= OWN_LIMITS.scenes; i += 1) expect(writeScene(sql, `s${i}`, scene, undefined, undefined, T1).ok).toBe(true);
    expect(writeScene(sql, "one-too-many", scene, undefined, undefined, T1)).toEqual({ ok: false, why: "full", version: 0 });
    expect(removeScene(sql, "nowhere", T1)).toEqual({ ok: false, why: "gone" });
    // Taking away the scene a visit starts in moves the start.
    const after = removeScene(sql, "main", T1);
    expect(after).toMatchObject({ ok: true, world: { start: "level-2" } });
    expect(getScene(sql, "main")).toBeNull();
    expect(getScene(sql, "level-2")).toEqual(scene);
  });

  it("changes its name, who sees it, who builds and where a visit starts", () => {
    const { sql } = made();
    writeScene(sql, "two", emptyScene("room", 40, 30), "Two", undefined, T0);
    const done = patchWorld(sql, { name: "Tea house", visibility: "public", editors: ["bob"], start: "two" }, T1);
    expect(done).toMatchObject({ ok: true, world: { name: "Tea house", about: "Come in", visibility: "public", editors: ["bob"], start: "two", updatedAt: T1 }, was: { name: "Tea room", visibility: "private" } });
    expect(patchWorld(sql, { start: "nowhere" }, T1)).toEqual({ ok: false, why: "scene" });
    expect(getWorld(sql)!.start).toBe("two");
    wipeOwn(sql);
    expect(getWorld(sql)).toBeNull();
    expect(patchWorld(sql, { name: "x" }, T1)).toEqual({ ok: false, why: "gone" });
    expect(writeScene(sql, "main", emptyScene("room", 40, 30), undefined, undefined, T1)).toEqual({ ok: false, why: "gone", version: 0 });
  });

  it("keeps small notes beside the world", () => {
    const { sql } = made();
    expect(noteOf(sql, "from")).toBeNull();
    setNote(sql, "from", { x: 1, y: 20, z: 3 });
    expect(noteOf(sql, "from")).toEqual({ x: 1, y: 20, z: 3 });
    setNote(sql, "from", null);
    expect(noteOf(sql, "from")).toBeNull();
  });

  it("keeps the shared state, within its limits", () => {
    const sql = db(migrateOwn);
    expect(statePut(sql, "mat:door", { color: "#ff0000" }, "a_ada")).toBe(true);
    expect(statePut(sql, "seat:spawn-1", "a_ada", "a_ada")).toBe(true);
    expect(statePut(sql, "mat:door", { color: "#00ff00" }, "a_bob")).toBe(true);
    expect([...stateAll(sql)]).toEqual([["mat:door", { value: { color: "#00ff00" }, by: "a_bob" }], ["seat:spawn-1", { value: "a_ada", by: "a_ada" }]]);
    expect(statePut(sql, "big", "x".repeat(OWN_LIMITS.stateValue), "a_ada")).toBe(false);
    expect(statePut(sql, "fn", undefined, "a_ada")).toBe(false);
    stateDrop(sql, "mat:door");
    expect([...stateAll(sql).keys()]).toEqual(["seat:spawn-1"]);
    for (let i = 1; i < OWN_LIMITS.stateKeys; i += 1) statePut(sql, `k${i}`, i, "a_ada");
    expect(stateAll(sql).size).toBe(OWN_LIMITS.stateKeys);
    expect(statePut(sql, "one-more", 1, "a_ada")).toBe(false);
    // A key that is already there can still be changed.
    expect(statePut(sql, "k1", "changed", "a_ada")).toBe(true);
  });

  it("holds no more shared state than is sent in one go", () => {
    const sql = db(migrateOwn);
    const most = Math.floor(STATE_BYTES / 16_002);
    for (let i = 0; i < most; i += 1) expect(statePut(sql, `screen:s${i}`, "x".repeat(16_000), "a_ada")).toBe(true);
    expect(statePut(sql, "screen:last", "x".repeat(16_000), "a_ada")).toBe(false);
  });
});

describe("the state everyone agrees on", () => {
  const state = (entries: Record<string, unknown>): Map<string, Held> => new Map(Object.entries(entries).map(([k, value]) => [k, { value, by: "a_x" }]));
  const adaIn = { id: ada.id, guest: false };
  const bobIn = { id: bob.id, guest: false };
  const guest = { id: "g_1", guest: true };

  it("knows who builds", () => {
    const world = { owner: ada, editors: ["bob"] };
    expect(roleIn(world, ada)).toBe("owner");
    expect(roleIn(world, bob)).toBe("edit");
    expect(roleIn(world, { id: "a_cy", name: "cy" })).toBe("visit");
    expect(roleIn(world, null)).toBe("visit");
    // A name is not an id: someone named like the owner's id is a visitor.
    expect(roleIn(world, { id: "a_eve", name: "a_ada" })).toBe("visit");
  });

  it("gives a body to the first who asks, and to nobody else until it is free", () => {
    const now = state({ "seat:p1": ada.id });
    expect(mayPut("seat:p2", "anything", adaIn, "visit", state({}))).toEqual({ ok: true, value: ada.id, drop: [] });
    expect(mayPut("seat:p1", bob.id, bobIn, "visit", now)).toEqual({ ok: false });
    expect(mayPut("seat:p1", bob.id, bobIn, "owner", now)).toEqual({ ok: false });
    expect(mayPut("seat:p1", ada.id, adaIn, "visit", now)).toEqual({ ok: true, value: ada.id, drop: [] });
  });

  it("lets a person be in one body at a time", () => {
    const now = state({ "seat:p1": ada.id, "seat:p3": bob.id });
    expect(mayPut("seat:p2", ada.id, adaIn, "visit", now)).toEqual({ ok: true, value: ada.id, drop: ["seat:p1"] });
  });

  it("lets a person say only that they themselves are ready", () => {
    expect(mayPut(`ready:${ada.id}`, "yes", adaIn, "visit", state({}))).toEqual({ ok: true, value: true, drop: [] });
    expect(mayPut(`ready:${bob.id}`, true, adaIn, "owner", state({}))).toEqual({ ok: false });
    expect(mayDrop(`ready:${ada.id}`, adaIn, "visit", state({ [`ready:${ada.id}`]: true }))).toBe(true);
    expect(mayDrop(`ready:${ada.id}`, bobIn, "owner", state({ [`ready:${ada.id}`]: true }))).toBe(false);
  });

  it("lets anyone signed in set the rest, and a guest nothing", () => {
    expect(mayPut("scene", { id: "main", at: 5 }, bobIn, "visit", state({}))).toEqual({ ok: true, value: { id: "main", at: 5 }, drop: [] });
    expect(mayPut("mat:door", { color: "#ff0000" }, bobIn, "visit", state({}))).toMatchObject({ ok: true });
    for (const key of ["scene", "seat:p1", "ready:g_1", "mat:door"]) expect(mayPut(key, 1, guest, "visit", state({}))).toEqual({ ok: false });
    expect(mayPut("bad key", 1, adaIn, "owner", state({}))).toEqual({ ok: false });
    expect(mayPut("k".repeat(121), 1, adaIn, "owner", state({}))).toEqual({ ok: false });
    expect(mayPut("vis:door", undefined, adaIn, "owner", state({}))).toEqual({ ok: false });
    expect(mayDrop("mat:door", bobIn, "visit", state({ "mat:door": 1 }))).toBe(true);
    expect(mayDrop("mat:door", guest, "visit", state({ "mat:door": 1 }))).toBe(false);
    expect(mayDrop("mat:gone", bobIn, "visit", state({}))).toBe(false);
  });

  it("lets a body be left by whoever is in it, or emptied by someone who builds", () => {
    const now = state({ "seat:p1": ada.id });
    expect(mayDrop("seat:p1", adaIn, "visit", now)).toBe(true);
    expect(mayDrop("seat:p1", bobIn, "visit", now)).toBe(false);
    expect(mayDrop("seat:p1", bobIn, "edit", now)).toBe(true);
  });

  it("empties a person's body and readiness when they leave", () => {
    const now = state({ "seat:p1": ada.id, "seat:p2": bob.id, [`ready:${ada.id}`]: true, [`ready:${bob.id}`]: true, "mat:door": ada.id, scene: { id: "main", at: 1 } });
    expect(leaving(ada.id, now)).toEqual(["seat:p1", `ready:${ada.id}`]);
    expect(leaving("a_nobody", now)).toEqual([]);
    expect(orphans(now, new Set([bob.id]))).toEqual(["seat:p1", `ready:${ada.id}`]);
    expect(orphans(now, new Set([ada.id, bob.id]))).toEqual([]);
  });

  it("is reset only by someone who builds, and keeps people in their bodies", () => {
    expect([mayReset("owner"), mayReset("edit"), mayReset("visit")]).toEqual([true, true, false]);
    expect(resetKeys(state({ "seat:p1": ada.id, [`ready:${ada.id}`]: true, "mat:door": 1, scene: {} }))).toEqual([`ready:${ada.id}`, "mat:door", "scene"]);
  });

  it("slows a flood of changes and lets a burst through", () => {
    const budget = newBudget(0);
    let passed = 0;
    for (let i = 0; i < 500; i += 1) if (spend(budget, 0)) passed += 1;
    expect(passed).toBe(120);
    expect(spend(budget, 500)).toBe(true);
    let later = 0;
    for (let i = 0; i < 500; i += 1) if (spend(budget, 1000)) later += 1;
    expect(later).toBe(39);
  });
});
