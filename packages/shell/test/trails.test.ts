import { describe, expect, it } from "vitest";
import { clampTrail, TRAIL_RIBBONS, TRAIL_SHAPES, TRAIL_WAYS } from "@egg/schema/creature";
import type { CreatureTrail } from "@egg/schema/creature";
import { FIGURES } from "../src/scene/objects/pets/figures/index.ts";
import { MONSTERS } from "../src/scene/objects/pets/monsters/index.ts";
import { packs, resolveCreature } from "../src/scene/objects/pets/packs.ts";
import { brightness } from "../src/scene/objects/sparkTints.ts";
import { bit, bitAt, BUDGET, buffers, CRUMBS, fill, FLOOR, follow, gapOf, isRibbon, lasts, live, perCrumb, ribbonLength, shareFor, SIZE, trace } from "../src/scene/objects/trails/bits.ts";
import type { Trace } from "../src/scene/objects/trails/bits.ts";
import { huesOf, OWN_TRAILS, trailOf, trailTints } from "../src/scene/objects/trails/own.ts";
import { POINTS, ribbon, ribbonBuffers, ribbonIndex, ribbons, STRIP_VERTS, STRIPS, stripesOf } from "../src/scene/objects/trails/ribbon.ts";
import { SPECIES } from "../src/types.ts";

const EYE = { x: 0, y: 2.15, z: 8.1 };
const TINTS = [1, 0, 0, 0, 1, 0, 0, 0, 1];
const made = (t: Partial<CreatureTrail>): CreatureTrail => clampTrail(t, () => undefined)!;
const one = (t: Partial<CreatureTrail>, seed = 11): Trace => trace(made(t), seed, 0.5, 0, TINTS);
/** Walks it along x at `speed` for `seconds`, a frame at a time, from the scene's time `from`. Returns the time it ends. */
function walk(t: Trace, seconds: number, speed = 0.55, from = 0, y = 0, fps = 60): number {
  let time = from;
  for (let i = 0; i <= seconds * fps; i++) {
    time = from + i / fps;
    follow(t, (time - from) * speed, y, 0, time, 1);
  }
  return time;
}
function out(t: Trace, time: number) {
  const all: ReturnType<typeof bit>[] = [];
  for (let slot = 0; slot < CRUMBS; slot++) for (let j = 0; j < perCrumb(t.trail); j++) { const o = bit(); if (bitAt(t, slot, j, time, EYE, o)) all.push(o); }
  return all;
}

describe("a trail's crumbs", () => {
  it("are dropped by the floor covered, not by the clock", () => {
    const slow = one({ shape: "dot" }), fast = one({ shape: "dot" }), choppy = one({ shape: "dot" });
    walk(slow, 4, 0.25);
    walk(fast, 1, 1);
    walk(choppy, 1, 1, 0, 0, 12);
    expect(slow.count).toBe(fast.count);
    expect(Math.abs(choppy.count - fast.count)).toBeLessThanOrEqual(1);
    expect(fast.count).toBe(Math.floor(1 / gapOf(fast, 1) + 1e-6));
    // Evenly, however long a frame was.
    const xs = [...Array(choppy.count)].map((_, i) => choppy.crumbs[i * 8]!);
    for (let i = 1; i < xs.length; i++) expect(xs[i]! - xs[i - 1]!).toBeCloseTo(gapOf(choppy, 1), 4);
  });

  it("are none for one standing still, bouncing on the spot, held, or set down across the room", () => {
    const t = one({ shape: "dot" });
    for (let i = 0; i < 120; i++) follow(t, 1, Math.abs(Math.sin(i / 9)) * 0.4, 2, i / 60, 1);
    expect(t.count).toBe(0);
    for (let i = 0; i < 120; i++) follow(t, 1 + i * 0.02, 0, 2, 2 + i / 60, 1, false);
    expect(t.count).toBe(0);
    follow(t, -3, 0, -1, 5, 1);
    expect(t.count).toBe(0);
    expect(live(t, 5)).toBe(false);
  });

  it("thin out in a busy room, and more of them for a trail that asks", () => {
    const few = one({ shape: "dot", rate: 0.5 }), many = one({ shape: "dot", rate: 2 }), shared = one({ shape: "dot" });
    walk(few, 2); walk(many, 2);
    expect(many.count).toBeGreaterThan(few.count * 3.5);
    expect(gapOf(shared, shareFor(20))).toBeGreaterThan(gapOf(shared, shareFor(2)) * 3);
    expect(shareFor(1)).toBe(1);
  });
});

describe("a trail's bits", () => {
  it("every shape going every way shows behind the creature, and is gone when its time is up", () => {
    for (const shape of TRAIL_SHAPES.filter((s) => !TRAIL_RIBBONS.includes(s))) {
      for (const way of TRAIL_WAYS) {
        for (const floor of [false, true]) {
          const t = one({ shape, way, floor });
          const end = walk(t, 1.2);
          const bits = out(t, end);
          expect(bits.length, `${shape} ${way}`).toBeGreaterThan(way === "flicker" ? 0 : 2);
          for (const b of bits) {
            expect(Number.isFinite(b.x + b.y + b.z + b.w + b.h + b.turn + b.alpha), `${shape} ${way}`).toBe(true);
            expect(b.x).toBeLessThan(end * 0.55 + 0.25);
            expect(b.y).toBeGreaterThanOrEqual(FLOOR - 1e-9);
            expect(b.y).toBeLessThan(1.2);
            expect(b.alpha).toBeGreaterThan(0);
            expect(b.alpha).toBeLessThanOrEqual(1);
            expect(Math.max(b.w, b.h)).toBeLessThan(0.4);
          }
          expect(out(t, end + lasts(t.trail) + 0.01), `${shape} ${way}`).toEqual([]);
          expect(live(t, end + lasts(t.trail) * 2 + 1)).toBe(false);
        }
      }
    }
  });

  it("go each their own way", () => {
    const at = (way: CreatureTrail["way"], floor = false) => { const t = one({ shape: "dot", way, floor }); const end = walk(t, 0.9); return { t, bits: out(t, end + 0.3), end }; };
    const middle = (0 + 0.34) * 0.5;
    expect(Math.min(...at("rise").bits.map((b) => b.y))).toBeGreaterThan(middle);
    // What falls reaches the floor and lies flat on it.
    const fell = at("fall").bits.filter((b) => b.y === FLOOR);
    expect(fell.length).toBeGreaterThan(0);
    for (const b of fell) expect(b.h).toBeLessThan(b.w * 0.5);
    const xs = at("scatter").bits.map((b) => b.z);
    expect(Math.max(...xs) - Math.min(...xs)).toBeGreaterThan(0.04);
    // On its grid.
    const cell = SIZE;
    for (const b of at("step").bits) { expect(Math.abs(b.x / cell - Math.round(b.x / cell))).toBeLessThan(1e-6); expect(b.w).toBeCloseTo(cell * 0.92, 6); }
    // Laid on the floor to one side and then the other.
    const prints = at("weave", true).bits;
    expect(new Set(prints.map((b) => Math.sign(b.z))).size).toBe(2);
    for (const b of prints) expect(b.y).toBe(FLOOR);
    const grew = at("swell").bits;
    expect(Math.max(...grew.map((b) => b.w))).toBeGreaterThan(SIZE * 1.2);
  });

  it("point the way it went, and lie as shallow as the floor looks", () => {
    const along = one({ shape: "dash" });
    walk(along, 1);
    for (const b of out(along, 1)) expect(Math.abs(Math.sin(b.turn))).toBeLessThan(0.02);
    // Coming toward you, the same dashes stand on end.
    const toward = one({ shape: "dash" });
    for (let i = 0; i <= 60; i++) follow(toward, 0, 0, i / 60 * 0.6, i / 60, 1);
    for (const b of out(toward, 1)) expect(Math.abs(Math.cos(b.turn))).toBeLessThan(0.02);
    const ring = one({ shape: "dot", fill: "line", way: "swell", floor: true });
    walk(ring, 1);
    for (const b of out(ring, 1)) { expect(b.h / b.w).toBeGreaterThan(0.12); expect(b.h / b.w).toBeLessThan(0.4); }
    // One in the air leaves nothing on the floor.
    const flyer = one({ shape: "dot", fill: "line", way: "swell", floor: true });
    walk(flyer, 1, 0.55, 0, 1.1);
    for (const b of out(flyer, 1)) { expect(b.y).toBeGreaterThan(1); expect(b.h).toBeCloseTo(b.w, 6); }
  });

  it("is the same every time, and never more than the room's budget", () => {
    const a = one({ shape: "plus", way: "scatter" }, 5), b = one({ shape: "plus", way: "scatter" }, 5), c = one({ shape: "plus", way: "scatter" }, 6);
    walk(a, 1); walk(b, 1); walk(c, 1);
    expect(out(a, 1.1)).toEqual(out(b, 1.1));
    expect(out(a, 1.1)).not.toEqual(out(c, 1.1));
    const crowd = [...Array(40)].map((_, i) => one({ shape: "dot", way: "scatter", rate: 3, life: 3 }, i));
    for (const t of crowd) walk(t, 3, 1.2);
    const data = buffers();
    expect(fill(crowd, 3, EYE, 1, data)).toBe(BUDGET);
    expect(fill([one({ shape: "flag" })], 3, EYE, 1, data)).toBe(0);
  });
});

describe("a ribbon", () => {
  it("runs from the creature back along its way, and thins to nothing at its end", () => {
    for (const shape of TRAIL_RIBBONS) {
      const t = one({ shape, spread: shape === "track" ? 0 : 1 });
      const end = walk(t, 4);
      const data = ribbonBuffers();
      expect(ribbon(t, end, EYE, 1, 0, data)).toBe(stripesOf(t));
      const x = (i: number) => data.position[i * 2 * 3]!;
      expect(x(0)).toBeCloseTo(t.x - 0.08, 3);
      for (let i = 1; i < POINTS; i++) expect(x(i)).toBeLessThan(x(i - 1) + 1e-6);
      expect(x(0) - x(POINTS - 1)).toBeGreaterThan(ribbonLength(t.trail) * 0.9);
      expect(x(0) - x(POINTS - 1)).toBeLessThan(ribbonLength(t.trail) * 1.1);
      expect(data.paint[3]).toBeCloseTo(1, 5);
      expect(data.paint[(POINTS - 1) * 2 * 4 + 3]).toBeLessThan(0.02);
      for (let i = 0; i < STRIP_VERTS * 3; i++) expect(Number.isFinite(data.position[i]!)).toBe(true);
      // A line on the floor lies on it; a flag stands up behind the body.
      const ys = [...Array(STRIP_VERTS)].map((_, i) => data.position[i * 3 + 1]!);
      if (shape === "track") for (const y of ys) expect(y).toBeCloseTo(FLOOR, 6);
      else expect(Math.min(...ys)).toBeGreaterThan(0.1);
      if (shape === "flag") expect(data.position[1]! - data.position[4]!).toBeGreaterThan(0.05);
    }
  });

  it("goes when its creature stops, and has a stripe for each colour it says", () => {
    const t = trace(made({ shape: "flag", colours: ["#3D6BFF", "#FFD338", "#FF7A9C"] }), 3, 0.5, 0, TINTS, 3);
    const end = walk(t, 1.5);
    const data = ribbonBuffers();
    expect(ribbon(t, end, EYE, 1, 0, data)).toBe(3);
    // The first stripe is the first colour and on top.
    expect([...data.paint.slice(0, 3)]).toEqual([1, 0, 0]);
    expect([...data.paint.slice(STRIP_VERTS * 4, STRIP_VERTS * 4 + 3)]).toEqual([0, 1, 0]);
    expect(data.position[1]).toBeGreaterThan(data.position[STRIP_VERTS * 3 + 1]!);
    for (let i = 0; i < 400; i++) follow(t, t.x, 0, 0, end + i / 60, 1);
    expect(ribbon(t, end + lasts(t.trail) + 0.05, EYE, 1, 0, data)).toBe(0);
    expect(isRibbon(t.trail)).toBe(true);
    // Never more strips than there are.
    const crowd = [...Array(40)].map((_, i) => trace(made({ shape: "flag", colours: ["#3D6BFF", "#FFD338", "#FF7A9C"] }), i, 0.5, 0, TINTS, 3));
    for (const c of crowd) walk(c, 1);
    expect(ribbons(crowd, 1, EYE, 1, data)).toBe(STRIPS);
    expect(Math.max(...ribbonIndex())).toBe(STRIPS * STRIP_VERTS - 1);
  });
});

describe("whose trail is whose", () => {
  it("every creature Egg brings has one of its own, written for it", () => {
    for (const [ref, doc] of Object.entries(FIGURES)) expect(doc.trail, ref).toBeDefined();
    for (const ref of [...SPECIES, ...Object.keys(MONSTERS)]) expect(OWN_TRAILS[ref], ref).toBeDefined();
    const all = packs()[0]!.creatures.map((c) => ({ ref: c.ref, trail: trailOf(resolveCreature(c.ref)) }));
    expect(all.length).toBe(SPECIES.length + Object.keys(MONSTERS).length + Object.keys(FIGURES).length);
    // No two alike, and between them every shape and every way.
    expect(new Set(all.map((a) => JSON.stringify(a.trail))).size).toBe(all.length);
    expect(new Set(all.map((a) => a.trail.shape))).toEqual(new Set(TRAIL_SHAPES));
    expect(new Set(all.map((a) => a.trail.way))).toEqual(new Set(TRAIL_WAYS));
    // None in the nursery's register.
    for (const s of TRAIL_SHAPES) expect(["star", "heart", "sparkle"]).not.toContain(s);
  });

  it("one that says none takes one from how it is drawn, the same every time", () => {
    const { trail: _, ...bare } = FIGURES.voxie!;
    const a = trailOf({ ref: "own:a", pack: "Yours", from: "made", known: true, doc: { ...bare, id: "a" } });
    const again = trailOf({ ref: "own:a", pack: "Yours", from: "made", known: true, doc: { ...bare, id: "a" } });
    expect(a.shape).toBe("square");
    expect(again).toEqual(a);
    expect(trailOf({ ref: "nobody", pack: "Egg", from: "ten", known: false })).toBeDefined();
  });

  it("is in the body's own colours, full and never grey, by day and by night", () => {
    expect(huesOf(["#FFFFFF", "#F4F4F8", "#101014"])).toEqual([]);
    expect(huesOf(["#3D6BFF", "#3D6BFF", "#FFD338", "#FF7A9C", "#3FCF7F"]).length).toBe(3);
    for (const c of packs()[0]!.creatures) {
      const who = resolveCreature(c.ref);
      for (const dark of [false, true]) {
        const { tints, colours } = trailTints(trailOf(who), [], who.doc, "#f2a93b", dark);
        expect(colours).toBeGreaterThanOrEqual(1);
        for (let i = 0; i < 9; i += 3) {
          const [r, g, b] = [tints[i]!, tints[i + 1]!, tints[i + 2]!];
          expect(Math.max(r, g, b) - Math.min(r, g, b), c.ref).toBeGreaterThan(0.4);
          const y = brightness(r, g, b);
          if (dark) expect(y, c.ref).toBeGreaterThan(0.12);
          else expect(y, c.ref).toBeLessThan(0.45);
        }
      }
    }
    // A colourless egg and a white body still get a colour.
    const { tints } = trailTints(made({ shape: "dot" }), ["#FFFFFF"], undefined, "#888888", false);
    expect(Math.max(...tints.slice(0, 3)) - Math.min(...tints.slice(0, 3))).toBeGreaterThan(0.4);
  });
});
