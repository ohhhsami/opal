import { describe, expect, it } from "vitest";
import { HANDS } from "../src/constants.ts";
import { createMedian3, createOneEuro } from "../src/core/filters.ts";

function spread(values: number[]): number {
  return Math.max(...values) - Math.min(...values);
}

describe("one-euro filter", () => {
  it("returns the first sample unchanged", () => {
    expect(createOneEuro(HANDS.pointerFilter).filter(42, 0)).toBe(42);
  });

  it("removes most of the jitter from a still signal", () => {
    const f = createOneEuro(HANDS.pointerFilter);
    const raw: number[] = [];
    const out: number[] = [];
    for (let i = 0; i < 90; i++) {
      const x = 500 + (i % 2 === 0 ? 3 : -3);
      raw.push(x);
      out.push(f.filter(x, i * 33));
    }
    expect(spread(out.slice(30))).toBeLessThan(spread(raw) * 0.35);
  });

  it("keeps up with a fast move", () => {
    const f = createOneEuro(HANDS.landmarkFilter);
    let out = 0;
    // 0.9 image widths per second, for one second.
    for (let i = 0; i <= 30; i++) out = f.filter((i / 30) * 0.9, i * 33.3);
    expect(0.9 - out).toBeLessThan(0.03);
  });

  it("settles on a step", () => {
    const f = createOneEuro(HANDS.pointerFilter);
    f.filter(0, 0);
    let out = 0;
    for (let i = 1; i <= 60; i++) out = f.filter(100, i * 33);
    expect(out).toBeCloseTo(100, 0);
  });

  it("ignores a sample with no time passed, and restarts after reset", () => {
    const f = createOneEuro(HANDS.pointerFilter);
    f.filter(10, 0);
    expect(f.filter(999, 0)).toBe(10);
    f.reset();
    expect(f.filter(7, 5)).toBe(7);
  });
});

describe("median of 3", () => {
  it("passes samples through until it has three", () => {
    const m = createMedian3();
    expect(m.push(5)).toBe(5);
    expect(m.push(9)).toBe(9);
    expect(m.push(7)).toBe(7);
  });

  it("drops a single spike", () => {
    const m = createMedian3();
    const out = [10, 10, 10, 400, 10, 10].map((x) => m.push(x));
    expect(Math.max(...out)).toBe(10);
  });

  it("follows a ramp, one sample late", () => {
    const m = createMedian3();
    const out = [1, 2, 3, 4, 5].map((x) => m.push(x));
    expect(out.slice(2)).toEqual([2, 3, 4]);
  });
});
