import type { InkStroke } from "@egg/schema";
import { describe, expect, it } from "vitest";
import { apply, clearSelection, pick, select, selection, selectionBox, within } from "../src/stage/selection.ts";

const line = (id: string, points: number[], arrow = false): InkStroke => ({ id, colour: "ink", width: 2, points, ...(arrow ? { arrow } : {}) });

describe("picking on the canvas", () => {
  it("picks alone, adds and takes away with Shift, and keeps a picked set whole when one of it is pressed", () => {
    clearSelection();
    pick("ink_a", false);
    pick("ink_b", true);
    expect(selection().ids).toEqual(["ink_a", "ink_b"]);
    pick("ink_a", false);
    expect(selection().ids).toEqual(["ink_a", "ink_b"]);
    pick("ink_a", true);
    expect(selection().ids).toEqual(["ink_b"]);
    pick("ink_c", false);
    expect(selection().ids).toEqual(["ink_c"]);
  });

  it("takes in the lines a box touches, along an arrow too", () => {
    const ink = [line("ink_a", [0, 0, 10, 10]), line("ink_b", [100, 100, 110, 110]), line("ink_c", [0, 50, 200, 50], true)];
    expect(within({ x: -5, y: -5, w: 20, h: 20 }, ink)).toEqual(["ink_a"]);
    expect(within({ x: 90, y: 40, w: 30, h: 20 }, ink)).toEqual(["ink_c"]);
    expect(within({ x: 300, y: 300, w: 5, h: 5 }, ink)).toEqual([]);
  });

  it("moves and scales points from the corner, and boxes what is picked", () => {
    expect(apply({ dx: 5, dy: 0, kx: 2, ky: 2, ox: 10, oy: 10 }, 20, 20)).toEqual([35, 30]);
    select(["ink_a"]);
    expect(selectionBox(["ink_a"], [line("ink_a", [0, 0, 10, 10])], { dx: 0, dy: 0, kx: 2, ky: 2, ox: -1, oy: -1 })).toEqual({ x: -1, y: -1, w: 24, h: 24 });
    // Wider only: the height stays.
    expect(selectionBox(["ink_a"], [line("ink_a", [0, 0, 10, 10])], { dx: 0, dy: 0, kx: 2, ky: 1, ox: -1, oy: -1 })).toEqual({ x: -1, y: -1, w: 24, h: 12 });
  });
});
