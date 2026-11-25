import type { InkStroke } from "@egg/schema";
import { describe, expect, it } from "vitest";
import { inkBounds, pathOf, strokesNear, thin } from "../src/stage/whiteboard.ts";

const stroke = (id: string, points: number[], width = 3): InkStroke => ({ id, colour: "ink", width, points });

describe("drawing on the canvas", () => {
  it("draws a smooth path through the points, and a dot for a single tap", () => {
    expect(pathOf([1, 2])).toBe("M1 2l0.01 0");
    expect(pathOf([0, 0, 10, 0, 20, 10])).toBe("M0 0Q10 0 15.0 5.0L20 10");
  });

  it("drops points too close to matter, but keeps the last", () => {
    expect(thin([0, 0, 0.2, 0.2, 0.4, 0.3, 5, 5, 5.1, 5.1])).toEqual([0, 0, 5, 5, 5.1, 5.1]);
  });

  it("erases only the lines within reach", () => {
    const lines = [stroke("a", [0, 0, 100, 0]), stroke("b", [0, 50, 100, 50]), stroke("c", [200, 200])];
    expect(strokesNear(lines, 50, 5, 4)).toEqual(["a"]);
    expect(strokesNear(lines, 50, 25, 4)).toEqual([]);
    expect(strokesNear(lines, 203, 200, 2)).toEqual(["c"]);
  });

  it("knows the box around everything drawn", () => {
    expect(inkBounds([])).toBeNull();
    expect(inkBounds([stroke("a", [0, 0, 10, 20], 2)])).toEqual({ x: -1, y: -1, w: 12, h: 22 });
  });
});
