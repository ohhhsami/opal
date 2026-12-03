import { clampLook } from "@egg/schema/creature-look";
import { describe, expect, it } from "vitest";
import { Vector3 } from "three/webgpu";
import { cardOf } from "../src/scene/objects/looks/card.ts";
import { building, geometryOf } from "../src/scene/objects/looks/build.ts";
import { cubes } from "../src/scene/objects/looks/voxels.ts";
import { HAIR_POINTS, styled } from "../src/scene/objects/looks/hair.ts";
import { ballsAt } from "../src/scene/objects/looks/blobs.ts";
import { melt } from "../src/scene/objects/looks/melt.ts";
import { ADVANCE, CELL, NIB, PITCH, glyph, hasGlyph } from "../src/scene/objects/looks/font.ts";
import { layout } from "../src/scene/objects/looks/text.ts";
import { PEN, REACH, fitted, penOf, runsOf } from "../src/scene/objects/looks/scribble.ts";
import { SCRIBBLE_KINDS } from "@egg/schema/creature-look";

const one = (flat: object) => clampLook({ style: "outline", flats: [flat] }).flats[0]!;

describe("the experimental parts, as meshes", () => {
  it("builds only the outside faces of a picture in cubes, and every corner's way out points to empty space", () => {
    const b = building();
    cubes(b, [1, 1], { layers: [["xx"], ["xx"]] }, "#ff0000", { x: 0, y: 0, z: 0, turn: 0, scale: 1, copy: 0 });
    // A 2 by 1 by 2 block: 4 cubes, 16 outside faces of 24.
    expect(b.index.length / 6).toBe(16);
    const g = geometryOf(b);
    const hull = g.getAttribute("hull");
    const position = g.getAttribute("position");
    for (let i = 0; i < hull.count; i++) {
      const out = new Vector3().fromBufferAttribute(hull, i);
      const at = new Vector3().fromBufferAttribute(position, i);
      expect(out.length()).toBeGreaterThan(0);
      // Out is away from the middle of the block.
      expect(out.dot(at)).toBeGreaterThan(0);
    }
  });

  it("draws every picture of a sprite, each knowing which it is", () => {
    const g = cardOf(one({ shape: "pixels", rows: ["x"], frames: [["xx"], ["x"]], fps: 2 }), new Vector3());
    const frames = new Set(Array.from(g.getAttribute("frame").array as Float32Array));
    expect([...frames].sort()).toEqual([0, 1, 2]);
  });

  it("marks a plain card as shown in every picture", () => {
    const g = cardOf(one({ shape: "disc", marks: [{ shape: "disc" }] }), new Vector3());
    expect(new Set(Array.from(g.getAttribute("frame").array as Float32Array))).toEqual(new Set([-1]));
  });

  it("widens what must be in view for a part that tumbles", () => {
    const still = cardOf(one({ shape: "box", size: [0.4, 0.1] }), new Vector3());
    const tumbling = cardOf(one({ shape: "box", size: [0.4, 0.1], tumble: [0.5, 0, 0] }), new Vector3());
    expect(tumbling.boundingSphere!.radius).toBeGreaterThanOrEqual(still.boundingSphere!.radius);
    expect(tumbling.boundingSphere!.center.length()).toBe(0);
  });

  it("styles every lock from a root on the scalp, never inside it, as long as it is written", () => {
    for (const hair of [{ count: 12, cover: 360, rise: 30, length: 1.2 }, { count: 5, cover: 30, rise: 80, length: 0.8, lift: 0.3, curl: 1 }, { count: 1, lift: 1, length: 0.2 }]) {
      const h = clampLook({ style: "outline", hair: [{ pos: [0, 0.6, 0], r: 0.25, width: 0.04, ...hair }] }).hair![0]!;
      const locks = styled(h);
      expect(locks).toHaveLength(h.count);
      const middle = new Vector3(...h.pos);
      for (const lock of locks) {
        expect(lock).toHaveLength(HAIR_POINTS);
        expect(lock[0]!.distanceTo(middle)).toBeCloseTo(h.r, 5);
        for (const p of lock.slice(1)) expect(p.distanceTo(middle)).toBeGreaterThanOrEqual(h.r + h.width - 1e-6);
        let long = 0;
        for (let k = 1; k < lock.length; k++) long += lock[k]!.distanceTo(lock[k - 1]!);
        // Waves and the scalp make it a little longer than written, never shorter.
        expect(long).toBeGreaterThanOrEqual(h.length * 0.98);
        expect(long).toBeLessThan(h.length * 1.6);
      }
    }
  });

  it("melts one ball into a closed surface its own size, every point facing out", () => {
    const out = { position: new Float32Array(30000), normal: new Float32Array(30000), colour: new Float32Array(30000), count: 0 };
    const count = melt([{ x: 0.1, y: 0.5, z: 0, r: 0.2, colour: [1, 0, 0] }], 0.5, 20, out);
    expect(count).toBeGreaterThan(300);
    expect(count % 3).toBe(0);
    for (let i = 0; i < count; i++) {
      const p = new Vector3(out.position[i * 3]! - 0.1, out.position[i * 3 + 1]! - 0.5, out.position[i * 3 + 2]!);
      expect(p.length()).toBeCloseTo(0.2, 1);
      expect(p.normalize().dot(new Vector3(out.normal[i * 3], out.normal[i * 3 + 1], out.normal[i * 3 + 2]))).toBeGreaterThan(0.9);
    }
  });

  it("joins two near balls into one surface and leaves two far ones apart", () => {
    const out = () => ({ position: new Float32Array(60000), normal: new Float32Array(60000), colour: new Float32Array(60000), count: 0 });
    const between = (gap: number) => {
      const o = out();
      melt([{ x: -gap, y: 0, z: 0, r: 0.15, colour: [1, 1, 1] }, { x: gap, y: 0, z: 0, r: 0.15, colour: [1, 1, 1] }], 0.6, 24, o);
      // Is there surface where the two would meet, near the middle?
      let near = 0;
      for (let i = 0; i < o.count; i++) if (Math.abs(o.position[i * 3]!) < 0.03) near += 1;
      return near;
    };
    expect(between(0.17)).toBeGreaterThan(0);
    expect(between(0.6)).toBe(0);
  });

  it("moves every kind of blob, and keeps the large ball still in the middle", () => {
    for (const kind of ["drift", "orbit", "drip", "rise"]) {
      const b = clampLook({ style: "outline", blobs: [{ kind, count: 8, size: 0.15, reach: [0.3, 0.3, 0.3] }] }).blobs![0]!;
      const now = ballsAt(b, 1);
      const later = ballsAt(b, 1.7);
      expect(now.length).toBeGreaterThan(0);
      expect(now.some((p, i) => later[i] && (p.x !== later[i]!.x || p.y !== later[i]!.y))).toBe(true);
      if (kind !== "drift") expect([now[0]!.x, now[0]!.y, now[0]!.z]).toEqual(b.pos);
    }
  });
});

describe("letters, as meshes", () => {
  it("has every character on a keyboard, each drawn inside its own cell", () => {
    for (let code = 33; code < 127; code++) {
      const ch = String.fromCharCode(code);
      expect(hasGlyph(ch), ch).toBe(true);
      for (const fine of [false, true]) {
        const strokes = glyph(ch, fine);
        expect(strokes.length, ch).toBeGreaterThan(0);
        for (const [x, y] of strokes.flat()) {
          expect(Number.isFinite(x) && Number.isFinite(y), ch).toBe(true);
          // An underline alone reaches into the next cell, so a row of them is one line.
          if (ch !== "_") expect(x - NIB >= CELL.left && x + NIB <= CELL.left + ADVANCE, `${ch} across`).toBe(true);
          expect(y - NIB >= CELL.foot && y + NIB <= CELL.foot + PITCH, `${ch} up`).toBe(true);
        }
      }
    }
    expect(hasGlyph(" ")).toBe(false);
  });

  it("fits lines into the part's size on cells that are all alike", () => {
    const { unit, left, top, cols, rows } = layout(1.2, 1, [["ab", "abcd"], ["a", "b", "c"]]);
    expect([cols, rows]).toEqual([4, 3]);
    expect(unit).toBeCloseTo(Math.min(1.2 / (4 * ADVANCE), 1 / (3 * PITCH)), 9);
    expect(left).toBeCloseTo((-4 * ADVANCE * unit) / 2, 9);
    expect(top).toBeCloseTo((3 * PITCH * unit) / 2, 9);
  });

  it("cuts letters from card inside the part's size, with a way out for the line and every picture knowing which it is", () => {
    const g = cardOf(one({ shape: "text", size: [0.6, 0.3], thick: 0.05, rows: ["^-^"], frames: [["-_-"]], fps: 2 }), new Vector3());
    const position = g.getAttribute("position");
    const hull = g.getAttribute("hull");
    expect(position.count).toBeGreaterThan(100);
    for (let i = 0; i < position.count; i++) {
      expect(Math.abs(position.getX(i))).toBeLessThanOrEqual(0.3 + 1e-6);
      expect(Math.abs(position.getY(i))).toBeLessThanOrEqual(0.15 + 1e-6);
      expect(Math.abs(position.getZ(i))).toBeCloseTo(0.025, 6);
      // The line grows in the card's own plane, and never by less than the pen.
      expect(hull.getZ(i)).toBe(0);
      expect(Math.hypot(hull.getX(i), hull.getY(i))).toBeGreaterThanOrEqual(1 - 1e-6);
    }
    expect([...new Set(Array.from(g.getAttribute("frame").array as Float32Array))].sort()).toEqual([0, 1]);
  });

  it("builds only the face of letters that have no line and always face whoever looks", () => {
    const thin = cardOf(one({ shape: "text", rows: ["o"], line: false, facing: "upright", thick: 0.05 }), new Vector3());
    const thick = cardOf(one({ shape: "text", rows: ["o"], line: false, facing: "front", thick: 0.05 }), new Vector3());
    expect(thin.getIndex()!.count).toBeLessThan(thick.getIndex()!.count / 3);
    for (let i = 0; i < thin.getAttribute("position").count; i++) expect(thin.getAttribute("position").getZ(i)).toBe(0);
  });

  it("colours a character by its place before its own ink, and its own ink before the part's colour", () => {
    const g = cardOf(one({ shape: "text", rows: ["ab", "ab"], tints: ["x ", "  "], inks: { x: "#ff0000", a: "#00ff00" }, color: "#0000ff", line: false, facing: "viewer" }), new Vector3());
    const [position, colour] = [g.getAttribute("position"), g.getAttribute("color")];
    const seen = new Set<string>();
    for (let i = 0; i < position.count; i++) seen.add(`${position.getX(i) < 0 ? "a" : "b"}${position.getY(i) > 0 ? 0 : 1}:${colour.getX(i)}${colour.getY(i)}${colour.getZ(i)}`);
    expect([...seen].sort()).toEqual(["a0:100", "a1:010", "b0:001", "b1:001"]);
  });
});

describe("scribbles, as meshes", () => {
  const said = (flat: object) => one({ shape: "scribble", ...flat });

  it("draws every kind as one unbroken line, and sticks as a stroke each", () => {
    for (const scribble of SCRIBBLE_KINDS) {
      const strokes = penOf({ scribble, laps: 6, wild: 0.7, seed: 4, boil: 1, roll: false }, 0);
      expect(strokes.length, scribble).toBe(scribble === "sticks" ? 6 : 1);
      for (const [x, y] of strokes.flat()) expect(Number.isFinite(x) && Number.isFinite(y), scribble).toBe(true);
      // The same document is the same scribble, and another seed is another.
      expect(penOf({ scribble, laps: 6, wild: 0.7, seed: 4, boil: 1, roll: false }, 0)).toEqual(strokes);
      expect(penOf({ scribble, laps: 6, wild: 0.7, seed: 5, boil: 1, roll: false }, 0)).not.toEqual(strokes);
    }
  });

  it("fits every picture into the part's size with room for the pen, each drawn a little differently", () => {
    for (const scribble of SCRIBBLE_KINDS) {
      const part = said({ scribble, size: [0.5, 0.3], laps: 6, bold: 2, boil: 4, roll: true });
      const { pen, pictures } = fitted(part.size, part);
      expect(pen).toBeCloseTo(PEN * 2, 9);
      expect(pictures).toHaveLength(4);
      const all = pictures.flat(2);
      expect(Math.max(...all.map((p) => Math.abs(p[0]))) + pen * REACH, scribble).toBeCloseTo(0.25, 6);
      expect(Math.max(...all.map((p) => Math.abs(p[1]))) + pen * REACH, scribble).toBeCloseTo(0.15, 6);
      expect(pictures[1]).not.toEqual(pictures[0]);
    }
    const g = cardOf(said({ scribble: "ball", size: [0.5, 0.3], boil: 3, thick: 0.04 }), new Vector3());
    const position = g.getAttribute("position");
    for (let i = 0; i < position.count; i++) {
      expect(Math.abs(position.getX(i))).toBeLessThanOrEqual(0.25 + 1e-6);
      expect(Math.abs(position.getY(i))).toBeLessThanOrEqual(0.15 + 1e-6);
    }
    expect([...new Set(Array.from(g.getAttribute("frame").array as Float32Array))].sort()).toEqual([0, 1, 2]);
    // Drawn once, it is shown in every picture.
    expect([...new Set(Array.from(cardOf(said({}), new Vector3()).getAttribute("frame").array as Float32Array))]).toEqual([-1]);
  });

  it("changes pen along the line in runs of different lengths, every pen used, later runs over earlier ones", () => {
    const starts = runsOf(241, 3, 10, 2);
    expect(starts[0]).toBe(0);
    expect(starts.length).toBeGreaterThanOrEqual(3);
    const lengths = starts.map((from, i) => (starts[i + 1] ?? 240) - from);
    expect(Math.min(...lengths)).toBeGreaterThanOrEqual(1);
    expect(new Set(lengths).size).toBeGreaterThan(1);
    // One pen is one run, and a line too short for its pens still gives each run a piece.
    expect(runsOf(241, 1, 10, 2)).toEqual([0]);
    expect(runsOf(4, 6, 10, 2)).toEqual([0, 1, 2]);

    const g = cardOf(said({ scribble: "loops", laps: 8, pens: ["#ff0000", "#00ff00", "#0000ff"], line: false, facing: "viewer" }), new Vector3());
    const [position, colour] = [g.getAttribute("position"), g.getAttribute("color")];
    const heights = new Map<string, Set<number>>();
    for (let i = 0; i < position.count; i++) {
      const key = `${colour.getX(i)}${colour.getY(i)}${colour.getZ(i)}`;
      heights.set(key, (heights.get(key) ?? new Set()).add(Math.round(position.getZ(i) * 1e5)));
    }
    expect([...heights.keys()].sort()).toEqual(["001", "010", "100"]);
    // No two runs share a depth, so where colours cross neither flickers through the other.
    const levels = [...heights.values()].flatMap((h) => [...h]);
    expect(new Set(levels).size).toBe(levels.length);
    expect(levels.length).toBeGreaterThan(3);
  });

  it("builds only the face of a scribble with no line that always faces whoever looks, and marks go over its last run", () => {
    const thin = cardOf(said({ line: false, facing: "viewer", thick: 0.05 }), new Vector3());
    const thick = cardOf(said({ line: false, facing: "front", thick: 0.05 }), new Vector3());
    expect(thin.getIndex()!.count).toBeLessThan(thick.getIndex()!.count / 2);
    const marked = cardOf(said({ line: false, facing: "viewer", pens: ["#ff0000", "#00ff00"], marks: [{ shape: "disc", color: "#0000ff" }] }), new Vector3());
    const [position, colour] = [marked.getAttribute("position"), marked.getAttribute("color")];
    let [top, mark] = [0, Infinity];
    for (let i = 0; i < position.count; i++) {
      if (colour.getZ(i) === 1) mark = Math.min(mark, position.getZ(i));
      else top = Math.max(top, position.getZ(i));
    }
    expect(mark).toBeGreaterThan(top);
  });
});
