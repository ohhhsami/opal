// The parts of a world of someone's own that are worked out on the page, as plain functions: what stops and holds a
// body, the body's own step, where a platform is on the shared clock, when a rule is due, the grid, undo, and a
// screen's page filled from its state.
import { describe, expect, it } from "vitest";
import type { OwnScene, Rule } from "@egg/schema/own-world";
import { reachOf, slide, supportOf, topAt, type Solid } from "../world/own/collide.ts";
import { createHistory } from "../world/own/history.ts";
import { bodySize, boxOf, freshId } from "../world/own/model.ts";
import { along, moveOf, offsetOf, type Move } from "../world/own/motion.ts";
import { allReady, dueBetween, inZone, keyName, writesOf } from "../world/own/rules.ts";
import { besideFace, blockMiddle, faceAxis, gridAcross, gridBlock, gridUp, nudgeAxis, snap, taken } from "../world/own/snap.ts";
import { fill, written } from "../world/own/template.ts";
import { airReach, aroundOf, groundReach, newWalker, settle, stepWalker, TUNE, type Intent, type Walker } from "../world/own/walk.ts";

const none = { x: 0, y: 0, z: 0 };
const at = (x: number, y: number, z: number) => ({ x, y, z });
const box = (x: number, y: number, z: number, sx: number, sy: number, sz: number, turn = none): Solid => ({ at: at(x, y, z), size: at(sx, sy, sz), turn });
const body = at(1, 2, 1);

describe("what stops a body sideways", () => {
  it("stops at a wall and slides along it", () => {
    const stopped = slide(at(0, 1, 0), at(5, 1, 0), body, [box(3, 1, 0, 2, 2, 4)]);
    expect(stopped.stopped).toEqual({ x: true, z: false });
    expect(stopped.at.x).toBeGreaterThan(1.3);
    expect(stopped.at.x).toBeLessThan(1.6);
    const slid = slide(at(0, 1, 0), at(5, 1, 4), body, [box(3, 1, 0, 2, 2, 2)]);
    expect(slid.stopped.x).toBe(true);
    expect(slid.at.z).toBe(4);
  });
  it("is not stopped by what is above it", () => {
    expect(slide(at(0, 1, 0), at(5, 1, 0), body, [box(3, 6, 0, 2, 2, 4)]).at.x).toBe(5);
  });
  it("meets a turned wall where its corners reach", () => {
    const stopped = slide(at(0, 1, 0), at(3.4, 1, 0), body, [box(3, 1, 0, 2, 2, 0.6, at(0, Math.PI / 4, 0))]);
    expect(stopped.stopped.x).toBe(true);
    expect(stopped.at.x).toBeLessThan(2.2);
    const reach = reachOf(at(123, 1.6, 27.4), at(-0.139376, 0.002381, -0.026014));
    expect(reach.y).toBeGreaterThan(4.2);
    expect(reach.y).toBeLessThan(4.4);
  });
  it("puts a body that is inside a wall back on the side it came from", () => {
    const wall = [box(3, 1, 0, 2, 2, 4)];
    expect(slide(at(1.7, 1, 0), at(1.7, 1, 0), body, wall).at.x).toBeLessThan(1.6);
    expect(slide(at(1.7, 1, 0), at(2.4, 1, 0), body, wall).at.x).toBeLessThan(1.6);
  });
});

describe("what holds a body up", () => {
  it("is the top of what is under it", () => {
    const held = supportOf(at(0, 2, 0), at(0, 2, 0), body, [box(0, 0.5, 0, 4, 1, 4)]);
    expect(held.has).toBe(true);
    expect(held.top).toBe(1);
    expect(held.groundY).toBe(2);
  });
  it("is met anywhere between where the body was and where it is going", () => {
    const held = supportOf(at(0, 2, 0), at(0, 2.18, 0), body, [box(0, 0.59, 0, 4, 1.18, 4)], 0.24);
    expect(held.has).toBe(true);
    expect(held.groundY).toBeCloseTo(2.18, 4);
  });
  it("is a ramp's real face under the feet, not its highest corner", () => {
    const ramp = box(0, 0, 0, 4, 1, 10, at(-Math.PI / 4, 0, 0));
    const middle = topAt(ramp, 0, 0), far = topAt(ramp, 0, 3);
    expect(middle).not.toBeNull();
    expect(far!).toBeGreaterThan(middle! + 2.5);
    const held = supportOf(at(0, 4.7071, 3), at(0, 4.7071, 3), body, [ramp], 0.4);
    expect(held.top).toBeCloseTo(3.7071, 3);
    expect(held.groundY).toBeCloseTo(4.7071, 3);
  });
  it("is not a face too steep to stand on, nor one the feet are beside", () => {
    expect(topAt(box(0, 0, 0, 4, 1, 4, at(1.45, 0, 0)), 0, 0)).toBeNull();
    expect(topAt(box(0, 0, 0, 4, 1, 4), 2.6, 0)).toBeNull();
    // Pressed against a box's side, a body is beside it and not on it.
    const wall = box(3, 1, 0, 2, 2, 4);
    const pressed = slide(at(0, 1.5, 0), at(5, 1.5, 0), body, [wall]).at;
    expect(supportOf(pressed, pressed, body, [wall], 3).has).toBe(false);
  });
});

const scene = (over: Partial<OwnScene> = {}): OwnScene => ({
  settings: { gravity: -9.8, sky: "blank", light: "even", view: "third", startOnReady: false },
  blocks: [], shapes: [], screens: [], texts: [], spawns: [], zones: [], effects: [], rules: [], ...over,
});
const material = { color: "#ffffff", texture: "none" as const, glow: 0 };
const block = (id: string, x: number, y: number, z: number, sx = 5, sy = 5, sz = 5) => ({ id, at: [x, y, z] as [number, number, number], size: [sx, sy, sz] as [number, number, number], material, hidden: false });
const still: Intent = { x: 0, z: 0, sprint: false, jumpAt: 0 };
const size = bodySize(5);
/** Steps a body at 60 a second. `intent` may change with the time in ms. */
function run(w: Walker, around: ReturnType<typeof aroundOf>, seconds: number, intent: (ms: number) => Intent = () => still, each?: (ms: number) => void): void {
  for (let i = 0; i < Math.round(seconds * 60); i += 1) {
    const ms = 1000 + (i * 1000) / 60;
    each?.(ms);
    stepWalker(w, intent(ms), around, 1 / 60, ms);
  }
}

describe("a body", () => {
  it("is 3 by 9 by 3 at the usual scale", () => expect(size).toEqual({ x: 3, y: 9, z: 3 }));

  it("falls to the floor and stands on it", () => {
    const around = aroundOf(scene(), new Map(), null, false);
    const w = newWalker(at(0, 20, 0), size);
    run(w, around, 2);
    expect(w.onGround).toBe(true);
    expect(w.at.y).toBeCloseTo(4.5, 4);
  });

  it("lands on a block under it, and falls again when it walks off", () => {
    const around = aroundOf(scene({ blocks: [block("a", 0, 2.5, 0)] }), new Map(), null, false);
    const w = newWalker(at(0, 30, 0), size);
    run(w, around, 3);
    expect(w.at.y).toBeCloseTo(9.5, 4);
    run(w, around, 0.35, () => ({ x: 1, z: 0, sprint: false, jumpAt: 0 }));
    // Past the edge and in the air: not standing at the old height, not yet on the floor.
    expect(w.at.x).toBeGreaterThan(4.1);
    expect(w.onGround).toBe(false);
    expect(w.at.y).toBeLessThan(9.5);
    run(w, around, 2);
    expect(w.onGround).toBe(true);
    expect(w.at.y).toBeCloseTo(4.5, 4);
  });

  it("is stopped by a block and does not climb it", () => {
    const around = aroundOf(scene({ blocks: [block("wall", 10, 2.5, 0)] }), new Map(), null, false);
    const w = newWalker(at(0, 4.5, 0), size);
    run(w, around, 2, () => ({ x: 1, z: 0, sprint: false, jumpAt: 0 }));
    expect(w.at.x).toBeCloseTo(10 - 2.5 - 1.5, 2);
    expect(w.at.y).toBeCloseTo(4.5, 4);
  });

  it("runs at its speed, and faster when sprinting", () => {
    const around = aroundOf(scene(), new Map(), null, false);
    const walk = newWalker(at(0, 4.5, 0), size), sprint = newWalker(at(0, 4.5, 0), size);
    run(walk, around, 2, () => ({ x: 1, z: 0, sprint: false, jumpAt: 0 }));
    run(sprint, around, 2, () => ({ x: 1, z: 0, sprint: true, jumpAt: 0 }));
    expect(walk.vel.x).toBeCloseTo(TUNE.walk, 2);
    expect(sprint.at.x).toBeGreaterThan(walk.at.x + 8);
  });

  it("jumps onto a block, landing only when it is all but touching it", () => {
    const around = aroundOf(scene({ blocks: [block("step", 8, 2.5, 0)] }), new Map(), null, true);
    const w = newWalker(at(0, 4.5, 0), size);
    run(w, around, 0.2);
    const heights: number[] = [];
    let landedFrom = Infinity;
    run(w, around, 2.5, (ms) => ({ x: ms < 1640 ? 1 : 0, z: 0, sprint: false, jumpAt: ms >= 1210 ? 1210 : 0 }), () => {
      if (!w.onGround) heights.push(w.at.y);
      else if (landedFrom === Infinity && heights.length > 0) landedFrom = heights[heights.length - 1]!;
    });
    expect(Math.max(...heights)).toBeGreaterThan(9.5 + 1);
    expect(Math.max(...heights)).toBeLessThan(4.5 + TUNE.jump + 0.3);
    expect(w.onGround).toBe(true);
    expect(w.at.y).toBeCloseTo(9.5, 4);
    // The last height in the air was within a step of the top: no snap from far above.
    expect(landedFrom - 9.5).toBeLessThan(0.5);
    expect(landedFrom - 9.5).toBeGreaterThan(-0.3);
  });

  it("does not jump where jumping is off, and forgets a press that came too early", () => {
    const off = aroundOf(scene(), new Map(), null, false), on = aroundOf(scene(), new Map(), null, true);
    const a = newWalker(at(0, 4.5, 0), size), b = newWalker(at(0, 20, 0), size);
    run(a, off, 0.5, (ms) => ({ ...still, jumpAt: ms >= 1100 ? 1100 : 0 }));
    expect(a.at.y).toBeCloseTo(4.5, 4);
    // Pressed a second before landing: by then it is too old to count.
    run(b, on, 3, () => ({ ...still, jumpAt: 1001 }));
    expect(b.at.y).toBeCloseTo(4.5, 4);
  });

  const platform = { id: "p", shape: "box" as const, at: [0, 0.8, 0] as [number, number, number], turn: [0, 0, 0] as [number, number, number], size: [12, 1.6, 7] as [number, number, number], material, solid: true, carries: true, facing: "fixed" as const, hidden: false };
  it("is carried by a platform it stands on, and left behind by one that only holds", () => {
    const move: Move = { delta: [10, 4, 10], ms: 3000, loop: "once", at: 2000 };
    const shared = new Map<string, unknown>([["move:p", move]]);
    for (const carries of [true, false]) {
      const around = aroundOf(scene({ shapes: [{ ...platform, carries, solid: true }] }), shared, null, false);
      const w = newWalker(at(0, 10, 0), size);
      run(w, around, 5, undefined, (ms) => settle(around, shared, ms));
      const p = around.byId.get("p")!;
      expect(p.at.x).toBeCloseTo(10, 4);
      if (carries) {
        expect(w.carry?.id).toBe("p");
        expect(w.at.x).toBeCloseTo(10, 3);
        expect(w.at.z).toBeCloseTo(10, 3);
        expect(w.at.y).toBeCloseTo(4 + 1.6 + 4.5, 3);
      } else {
        expect(w.carry).toBeNull();
        expect(w.at.x).toBeLessThan(9);
      }
    }
  });
  it("walks up a ramp that carries, standing on its face", () => {
    const ramp = { ...platform, id: "r", at: [0, 0, 6] as [number, number, number], size: [6, 1, 14] as [number, number, number], turn: [-0.35, 0, 0] as [number, number, number] };
    const around = aroundOf(scene({ shapes: [ramp] }), new Map(), null, false);
    const w = newWalker(at(0, 4.5, 0), size);
    run(w, around, 0.45, () => ({ x: 0, z: 1, sprint: false, jumpAt: 0 }));
    expect(w.onGround).toBe(true);
    expect(w.at.y).toBeCloseTo(topAt(around.byId.get("r")!, w.at.x, w.at.z)! + 4.5, 3);
    expect(w.at.y).toBeGreaterThan(5.5);
  });
  it("keeps inside the world, and reaches as far as its size says", () => {
    const world = boxOf({ width: 40, length: 30, height: 20 });
    expect(world).toEqual({ minX: -20, maxX: 20, minY: 0, maxY: 20, minZ: -15, maxZ: 15 });
    const around = aroundOf(scene(), new Map(), world, false);
    const w = newWalker(at(0, 4.5, 0), size);
    run(w, around, 3, () => ({ x: 1, z: 0, sprint: true, jumpAt: 0 }));
    expect(w.at.x).toBeCloseTo(18.5, 4);
    expect(airReach(4.5)).toBe(1.25);
    expect(groundReach(4.5)).toBe(3.375);
  });
});

describe("a platform on the shared clock", () => {
  const move = (loop: Move["loop"]): Move => ({ delta: [10, 0, -4], ms: 2000, loop, at: 1000 });
  it("goes once and stays", () => {
    expect(along(move("once"), 500)).toBe(0);
    expect(along(move("once"), 2000)).toBe(0.5);
    expect(along(move("once"), 9000)).toBe(1);
  });
  it("goes there and back, or starts again", () => {
    expect(along(move("pingpong"), 3000)).toBe(1);
    expect(along(move("pingpong"), 3500)).toBe(0.75);
    expect(along(move("pingpong"), 5000)).toBe(0);
    expect(along(move("loop"), 3500)).toBe(0.25);
    expect(offsetOf(move("pingpong"), 2000)).toEqual({ x: 5, y: 0, z: -2 });
    expect(offsetOf(null, 2000)).toEqual({ x: 0, y: 0, z: 0 });
  });
  it("is read only from a whole move", () => {
    expect(moveOf({ delta: [1, 2, 3], ms: 0, loop: "sideways", at: 5 })).toEqual({ delta: [1, 2, 3], ms: 1, loop: "pingpong", at: 5 });
    expect(moveOf({ delta: [1, 2], ms: 100, at: 5 })).toBeNull();
    expect(moveOf("soon")).toBeNull();
  });
});

describe("rules", () => {
  const rule = (over: Partial<Rule>): Rule => ({ id: "r", when: "timer", do: "set_visible", from: null, to: "door", key: null, afterMs: 0, ...over });
  it("of the scene's own time come due once, in order", () => {
    const rules = [rule({ id: "late", afterMs: 5000 }), rule({ id: "start", when: "scene_start" }), rule({ id: "soon", afterMs: 1000 }), rule({ id: "zone", when: "zone_enter" })];
    expect(dueBetween(rules, 10_000, 9999, 11_000).map((d) => d.rule.id)).toEqual(["start", "soon"]);
    expect(dueBetween(rules, 10_000, 11_000, 14_000)).toEqual([]);
    expect(dueBetween(rules, 10_000, 14_000, 15_000).map((d) => [d.rule.id, d.at])).toEqual([["late", 15_000]]);
  });
  it("know a zone, a key and when everyone is ready", () => {
    const zone = { at: [0, 5, 0] as [number, number, number], size: [10, 10, 4] as [number, number, number] };
    expect(inZone(zone, at(4.9, 9, -2))).toBe(true);
    expect(inZone(zone, at(4.9, 9, -2.1))).toBe(false);
    expect([keyName(" "), keyName("Spacebar"), keyName("E"), keyName("ArrowLeft")]).toEqual(["space", "space", "e", "arrowleft"]);
    expect(allReady(new Map())).toBe(false);
    expect(allReady(new Map<string, unknown>([["seat:a", "p1"], ["seat:b", "p2"], ["ready:p1", true]]))).toBe(false);
    expect(allReady(new Map<string, unknown>([["seat:a", "p1"], ["seat:b", "p2"], ["ready:p1", true], ["ready:p2", true]]))).toBe(true);
  });
  it("write what they do to the shared state", () => {
    const s = scene({ effects: [{ id: "fx", effect: "sparkles", target: "door", color: "#ff4fa8", on: true }] });
    const shared = new Map<string, unknown>([["fx:fx", false], ["screen:board", { score: 1, team: { name: "a" } }]]);
    expect(writesOf(rule({ do: "move_platform", to: "lift", delta: [0, 10, 0], ms: 2000, loop: "once" }), 7000, s, "main", shared, true)).toEqual([{ key: "move:lift", value: { delta: [0, 10, 0], ms: 2000, loop: "once", at: 7000 } }]);
    expect(writesOf(rule({ do: "start_scene", to: null }), 7000, s, "main", shared, true)).toEqual([{ key: "scene", value: { id: "main", at: 7000 } }]);
    expect(writesOf(rule({ do: "set_material", material: { color: "#7ce85b" } }), 0, s, "main", shared, false)).toEqual([{ key: "mat:door", value: { color: "#7ce85b" } }]);
    // One person's flip is from how it is now; everyone's is from how it was written, so many flips are one.
    expect(writesOf(rule({ do: "toggle_effect", to: "fx" }), 0, s, "main", shared, false)[0]!.value).toBe(true);
    expect(writesOf(rule({ do: "toggle_effect", to: "fx" }), 0, s, "main", shared, true)[0]!.value).toBe(false);
    expect(writesOf(rule({ do: "set_screen_state", to: "board", path: "state.team.score", value: 3 }), 0, s, "main", shared, false)).toEqual([{ key: "screen:board", value: { score: 1, team: { name: "a", score: 3 } } }]);
    expect(writesOf(rule({ do: "push" }), 0, s, "main", shared, false)).toEqual([]);
  });
});

describe("the grid", () => {
  const world = boxOf({ width: 40, length: 30, height: 20 });
  it("keeps a block's edges on the block lines and the block inside the world", () => {
    expect(gridAcross(1, 5, -20, 20)).toBe(2.5);
    expect(gridAcross(-0.1, 5, -20, 20)).toBe(-2.5);
    expect(gridAcross(100, 5, -20, 20)).toBe(17.5);
    expect(gridAcross(3, 10, -20, 20)).toBe(5);
    expect(gridUp(0.4, 5, 20)).toBe(2.5);
    expect(gridUp(6, 5, 20)).toBe(7.5);
    expect(gridUp(50, 5, 20)).toBe(17.5);
    expect(gridBlock([1, 0, -14], [5, 5, 5], world)).toEqual([2.5, 2.5, -12.5]);
  });
  it("puts a new block in the space the pointed face looks into", () => {
    expect(faceAxis(at(0.1, 0.9, 0.2))).toEqual([0, 1, 0]);
    expect(faceAxis(at(-0.9, 0.1, 0))).toEqual([-1, 0, 0]);
    expect(besideFace(at(3, 5, 1), at(0, 1, 0), [5, 5, 5], world)).toEqual([2.5, 7.5, 2.5]);
    expect(besideFace(at(5, 2, 1), at(1, 0, 0), [5, 5, 5], world)).toEqual([7.5, 2.5, 2.5]);
  });
  it("knows a taken space, and that touching is not taking", () => {
    const blocks = [block("a", 2.5, 2.5, 2.5)];
    expect(taken([2.5, 2.5, 2.5], [5, 5, 5], blocks)).toBe(true);
    expect(taken([7.5, 2.5, 2.5], [5, 5, 5], blocks)).toBe(false);
    expect(taken([2.5, 2.5, 2.5], [5, 5, 5], blocks, "a")).toBe(false);
  });
  it("places other things on block middles, snaps, and nudges the way the view points", () => {
    expect(blockMiddle(1, 3, -20, 20)).toBe(2.5);
    expect(blockMiddle(19.9, 12, -20, 20)).toBe(14);
    expect(snap(1.26, 0.25)).toBe(1.25);
    expect(snap(0.34, 0.1)).toBe(0.3);
    expect(nudgeAxis("up", 0)).toEqual([0, 0, -5]);
    expect(nudgeAxis("right", 0)).toEqual([5, 0, 0]);
    expect(nudgeAxis("up", Math.PI / 2)).toEqual([-5, 0, 0]);
  });
  it("gives every new thing a name no other has", () => {
    const s = scene({ blocks: [block("block-1", 0, 0, 0), block("block-3", 0, 0, 0)], zones: [{ id: "block-4", label: "", at: [0, 0, 0], size: [1, 1, 1] }] });
    expect(freshId(s, "block")).toBe("block-5");
    expect(freshId(s, "shape")).toBe("shape-1");
    expect(freshId(s, "shape", new Set(["shape-1"]))).toBe("shape-2");
  });
});

describe("undo and redo", () => {
  it("go back and forward through what was noted", () => {
    const h = createHistory("a");
    h.note("b");
    h.note("b");
    h.note("c");
    expect(h.undo()).toBe("b");
    expect(h.undo()).toBe("a");
    expect(h.undo()).toBeNull();
    expect(h.redo()).toBe("b");
    h.note("d");
    expect(h.canRedo()).toBe(false);
    expect(h.undo()).toBe("b");
  });
  it("keep fifty steps", () => {
    const h = createHistory("0");
    for (let i = 1; i <= 80; i += 1) h.note(String(i));
    let steps = 0, last = "";
    for (let back = h.undo(); back !== null; back = h.undo()) { steps += 1; last = back; }
    expect(steps).toBe(50);
    expect(last).toBe("30");
  });
});

describe("a screen's page", () => {
  const state = { score: 3, team: { name: "Red <b>" }, open: true, mode: "play", none: null };
  it("is filled from its state, as text", () => {
    expect(fill("<p>{{state.score}} {{ team.name }} {{state.missing}}{{none}}</p>", state)).toBe("<p>3 Red &lt;b&gt; </p>");
  });
  it("shows a part when a place is set, or is a value", () => {
    expect(fill("{{#if state.open}}in{{/if}}{{#if state.shut}}out{{/if}}", state)).toBe("in");
    expect(fill('{{#eq state.mode "play"}}go{{/eq}}{{#eq state.mode "wait"}}stop{{/eq}}{{#eq score 3}}three{{/eq}}{{#eq open true}}!{{/eq}}', state)).toBe("gothree!");
    expect(fill('{{#if open}}a{{#eq mode "play"}}b{{#if shut}}c{{/if}}{{/eq}}{{/if}}', state)).toBe("ab");
  });
  it("has one place set without the rest changing", () => {
    const before = { a: { b: 1 }, c: 2 };
    expect(written(before, "state.a.d", 5)).toEqual({ a: { b: 1, d: 5 }, c: 2 });
    expect(before).toEqual({ a: { b: 1 }, c: 2 });
    expect(written(before, "__proto__.x", 1)).toEqual({ a: { b: 1 }, c: 2, x: 1 });
  });
});
