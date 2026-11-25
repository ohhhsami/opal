import { describe, expect, it } from "vitest";
import { fitMap, fromMap, seen, union } from "../src/stage/minimap.ts";

describe("the small map of the canvas", () => {
  it("boxes everything, and nothing when the canvas is empty", () => {
    expect(union([])).toBeNull();
    expect(union([{ x: 0, y: 0, w: 100, h: 50 }, null, { x: 300, y: -20, w: 100, h: 40 }])).toEqual({ x: 0, y: -20, w: 400, h: 70 });
  });

  it("fits the canvas whole and centred, and turns a press back into a place on it", () => {
    const world = { x: 100, y: 100, w: 1000, h: 200 };
    const f = fitMap(world, 184, 120, 6);
    expect(f.k).toBeCloseTo(0.172);
    // The middle of the canvas is the middle of the map.
    const mid = fromMap(f, 92, 60);
    expect(mid.x).toBeCloseTo(600);
    expect(mid.y).toBeCloseTo(200);
    // Its left edge is six pixels in.
    expect((world.x - f.x) * f.k).toBeCloseTo(6);
  });

  it("knows the part in view from the pan and zoom", () => {
    expect(seen({ x: -200, y: 100 }, 2, { w: 800, h: 600 })).toEqual({ x: 100, y: -50, w: 400, h: 300 });
  });
});
