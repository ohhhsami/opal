import { describe, expect, it } from "vitest";
import { nearestTarget, nextTarget, rectDistance } from "../src/core/spatial.ts";
import type { TargetRect } from "../src/types.ts";
import { byLabel, page } from "./helpers.ts";

const rect = (ref: string, left: number, top: number, width: number, height: number): TargetRect => ({ ref, kind: "field", label: ref, left, top, width, height });

// Two fields side by side with an 8 px gap, inside one card.
const a = rect("a", 100, 100, 200, 40);
const b = rect("b", 308, 100, 200, 40);
const card = rect("card", 60, 60, 500, 300);

describe("distance to a target", () => {
  it("is zero inside and measured to the nearest edge outside", () => {
    expect(rectDistance(a, { x: 150, y: 120 })).toBe(0);
    expect(rectDistance(a, { x: 90, y: 120 })).toBe(10);
    expect(rectDistance(a, { x: 303, y: 144 })).toBe(5);
  });
});

describe("nearest target", () => {
  it("takes the nearest however far, unless a radius is given", () => {
    expect(nearestTarget({ x: 90, y: 120 }, [a, b])?.ref).toBe("a");
    expect(nearestTarget({ x: -900, y: 120 }, [a, b])?.ref).toBe("a");
    expect(nearestTarget({ x: 30, y: 120 }, [a, b], 56)).toBeNull();
    expect(nearestTarget({ x: 30, y: 120 }, [])).toBeNull();
  });

  it("prefers the smallest target under the point", () => {
    expect(nearestTarget({ x: 150, y: 120 }, [card, a, b])?.ref).toBe("a");
    expect(nearestTarget({ x: 150, y: 300 }, [card, a, b])?.ref).toBe("card");
  });
});

describe("the next stop in a direction", () => {
  const go = (from: string, dir: "left" | "right" | "up" | "down") => nextTarget(byLabel(from), dir, page)?.label ?? null;

  it("walks a column one field at a time, both ways", () => {
    expect(go("Name", "down")).toBe("Status");
    expect(go("Status", "down")).toBe("Total");
    expect(go("Total", "up")).toBe("Status");
    expect(go("Status", "up")).toBe("Name");
  });

  it("walks a row whatever the gaps between its stops", () => {
    expect(go("Back", "right")).toBe("Search");
    expect(go("Search", "right")).toBe("Settings");
    expect(go("Settings", "left")).toBe("Search");
  });

  it("prefers what is straight ahead over what is nearer but off to the side", () => {
    const from = rect("from", 100, 100, 100, 40);
    const ahead = rect("ahead", 600, 100, 100, 40);
    const aside = rect("aside", 230, 190, 100, 40);
    expect(nextTarget(from, "right", [from, ahead, aside])?.ref).toBe("ahead");
    expect(nextTarget(from, "down", [from, ahead, aside])?.ref).toBe("aside");
  });

  it("among several straight ahead, takes the one nearest its own middle", () => {
    // Notes spans all three fields: going left lands on the middle one.
    expect(go("Notes", "left")).toBe("Status");
    expect(go("Status", "right")).toBe("Notes");
  });

  it("reaches a stop that is off to the side when nothing is straight ahead", () => {
    expect(go("Name", "up")).toBe("Search");
    expect(go("Notes", "down")).toBe("Order 2");
  });

  it("does not take a stop that is more aside than ahead", () => {
    const from = rect("from", 100, 100, 100, 40);
    const wide = rect("wide", 900, 150, 100, 40);
    expect(nextTarget(from, "down", [from, wide])).toBeNull();
    expect(nextTarget(from, "right", [from, wide])?.ref).toBe("wide");
  });

  it("stops at the edge", () => {
    expect(go("Back", "left")).toBeNull();
    expect(go("Back", "up")).toBeNull();
    expect(go("Order 2", "down")).toBeNull();
  });
});
