import { BoardItem } from "@egg/schema";
import { describe, expect, it } from "vitest";
import { handlesFor, keeps, resized, scaleFrom, STILL } from "../src/stage/resize.ts";
import { shapePath } from "../src/stage/shapes.ts";
import { arrowPath, dashOf } from "../src/stage/whiteboard.ts";

const item = (kind: BoardItem["kind"], x: number, y: number, w: number, h: number, more: Partial<BoardItem> = {}): BoardItem => ({ id: "bi_x", kind, x, y, w, h, colour: "ink", ...more });
const box = { x: 100, y: 100, w: 200, h: 100 };

describe("resizing what is picked", () => {
  it("a side changes one measure, a corner both, each on its own, and the far side stays put", () => {
    expect(scaleFrom("e", box, { x: 400, y: 0 }, false)).toEqual({ dx: 0, dy: 0, kx: 1.5, ky: 1, ox: 100, oy: 100 });
    expect(scaleFrom("n", box, { x: 0, y: 50 }, false)).toEqual({ dx: 0, dy: 0, kx: 1, ky: 1.5, ox: 100, oy: 200 });
    expect(scaleFrom("se", box, { x: 400, y: 300 }, false)).toMatchObject({ kx: 1.5, ky: 2, ox: 100, oy: 100 });
    expect(scaleFrom("nw", box, { x: 0, y: 150 }, false)).toMatchObject({ kx: 1.5, ky: 0.5, ox: 300, oy: 200 });
  });

  it("keeps proportions with Shift, and never goes through itself", () => {
    expect(scaleFrom("se", box, { x: 400, y: 300 }, true)).toMatchObject({ kx: 2, ky: 2 });
    // A side that keeps proportions grows about the middle of the other measure.
    expect(scaleFrom("e", box, { x: 500, y: 0 }, true)).toMatchObject({ kx: 2, ky: 2, ox: 100, oy: 150 });
    const through = scaleFrom("e", box, { x: -500, y: 0 }, false);
    expect(through.kx).toBeCloseTo(0.04);
    expect(through.ky).toBe(1);
  });

  it("gives round things corners only and words alone no top or bottom, and cards no handles at all", () => {
    expect(handlesFor(["badge", "sticker"])).toEqual(["nw", "ne", "se", "sw"]);
    expect(handlesFor(["text"])).toEqual(["nw", "ne", "e", "se", "sw", "w"]);
    expect(handlesFor(["badge", "shape", "card"])).toHaveLength(8);
    expect(handlesFor(["card"])).toEqual([]);
    expect(keeps(["badge"], "se")).toBe(true);
    expect(keeps(["text"], "se")).toBe(true);
    expect(keeps(["text"], "e")).toBe(false);
    expect(keeps(["shape", "badge"], "se")).toBe(false);
  });

  it("keeps each kind as it should be: a shape free, a badge round, words wrapping or growing", () => {
    const wider = { ...STILL, kx: 2, ox: 0, oy: 0 }, twice = { ...STILL, kx: 2, ky: 2 };
    expect(resized(item("shape", 10, 10, 100, 50), wider)).toMatchObject({ x: 20, y: 10, w: 200, h: 50 });
    expect(resized(item("note", 0, 0, 200, 200), { ...STILL, ky: 0.1 })).toMatchObject({ w: 200, h: 72 });
    // Stretched one way with other things, a badge grows by the lesser measure about its own middle.
    expect(resized(item("badge", 100, 100, 28, 28), wider)).toMatchObject({ x: 200, y: 86, w: 56, h: 56 });
    expect(resized(item("badge", 0, 0, 28, 28), twice)).toMatchObject({ x: 0, y: 0, w: 56, h: 56 });
    expect(resized(item("text", 0, 0, 260, 40, { size: "m" }), wider)).toMatchObject({ w: 520, h: 40 });
    expect(resized(item("text", 0, 0, 260, 40, { size: "m" }), wider).font).toBeUndefined();
    expect(resized(item("text", 0, 0, 260, 40, { size: "m" }), twice)).toMatchObject({ w: 520, h: 80, font: 36 });
    // Only moved: nothing about its size changes.
    expect(resized(item("text", 0, 0, 260, 40), { ...STILL, dx: 5, dy: 7 })).toEqual(item("text", 5, 7, 260, 40));
  });

  it("is accepted as kept: every look the bar can give passes the schema", () => {
    expect(BoardItem.safeParse(item("note", 0, 0, 200, 200, { colour: "yellow", text: "Call Ana", face: "serif", italic: true, valign: "top" })).success).toBe(true);
    expect(BoardItem.safeParse(item("shape", 0, 0, 200, 200, { shape: "hexagon", stroke: "dotted", line: 4, fill: "none", font: 31.5, underline: true, strike: true })).success).toBe(true);
    expect(BoardItem.safeParse(item("table", 0, 0, 200, 200, { header: false, cells: [["a"]] })).success).toBe(true);
    expect(BoardItem.safeParse(item("shape", 0, 0, 200, 200, { shape: "blob" as never })).success).toBe(false);
  });
});

describe("how lines and shapes are drawn", () => {
  it("draws every shape as one closed path inside its box", () => {
    for (const shape of ["rect", "pill", "ellipse", "diamond", "triangle", "hexagon", "star", "bubble"] as const) {
      const d = shapePath(shape, 200, 120, 2);
      expect(d.startsWith("M") && d.endsWith("Z")).toBe(true);
      expect(d).not.toMatch(/NaN|-\d/);
      const numbers = d.match(/\d+(\.\d+)?/g)!.map(Number);
      expect(Math.max(...numbers)).toBeLessThanOrEqual(200);
    }
  });

  it("gives an arrow one head, two, or none, and breaks a line by its width", () => {
    const one = arrowPath([0, 0, 100, 0], 3), both = arrowPath([0, 0, 100, 0], 3, "both");
    expect(arrowPath([0, 0, 100, 0], 3, "none")).toBe("M0 0L100 0");
    expect(both.startsWith(one)).toBe(true);
    expect(both.endsWith("L0 0L16.1 7.2") || /L0 0L1\d\.\d -?\d/.test(both)).toBe(true);
    expect(dashOf({ width: 4, dash: "dashed" })).toBe("12 10.4");
    expect(dashOf({ width: 4 })).toBeUndefined();
  });
});
