import { describe, expect, it } from "vitest";
import { DOT, held, REST, WORK } from "../src/orb/small.ts";
import { SHAPES, type ShapeName } from "../src/wisp/shapes.ts";

describe("Chief's cursor, its orb small", () => {
  it("rests small by the line with nothing lit inside it", () => {
    expect(held("rest")).toEqual({ size: REST, figure: null, talk: false, work: 0 });
    // Resting is resting, on the small picture of another screen too.
    expect(held("rest", true).size).toBe(REST);
  });

  it("grows and lights every act inside it from the cursor's own strokes", () => {
    for (const name of Object.keys(SHAPES) as ShapeName[]) {
      if (name === "rest" || name === "dot" || name === "speak") continue;
      const h = held(name);
      expect(h.size, name).toBe(WORK);
      expect(h.figure, name).toBe(SHAPES[name]);
      expect(h.talk, name).toBe(false);
    }
  });

  it("moves with its voice when it speaks, and shows no figure then", () => {
    expect(held("speak")).toEqual({ size: REST, figure: null, talk: true, work: 0 });
  });

  it("spins at work, slower to think, and holds still for a mark that is over or waits for you", () => {
    expect(held("bash").work).toBeGreaterThan(held("think").work);
    expect(held("think").work).toBeGreaterThan(0);
    for (const name of ["done", "fail", "ask"] as const) expect(held(name).work, name).toBe(0);
  });

  it("is a dot on the mini window, whatever it is doing there", () => {
    for (const name of ["write", "data", "speak", "think"] as const) expect(held(name, true)).toMatchObject({ size: DOT, figure: null });
    expect(DOT).toBeLessThan(REST);
    expect(REST).toBeLessThan(WORK);
  });
});
