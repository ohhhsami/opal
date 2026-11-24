import { describe, expect, it } from "vitest";
import { HANDS } from "../src/constants.ts";
import { createPointerMapper, fromView, toView } from "../src/core/pointer.ts";
import type { Point } from "../src/types.ts";

const view = { width: 1600, height: 900 };

/** Feeds the same camera point until the pointer has settled. */
function settle(mapper: ReturnType<typeof createPointerMapper>, tip: Point, from: number, frames = 60) {
  let out = { x: 0, y: 0 };
  for (let i = 0; i < frames; i++) out = mapper.map(tip, from + i * 33, view, true);
  return out;
}

describe("camera to viewport", () => {
  it("mirrors, so the pointer moves the way the hand does", () => {
    expect(toView({ x: 0.3, y: 0.5 }, view, true).x).toBeGreaterThan(view.width / 2);
    expect(toView({ x: 0.3, y: 0.5 }, view, false).x).toBeLessThan(view.width / 2);
  });

  it("keeps the centre in the centre", () => {
    expect(toView({ x: 0.5, y: 0.5 }, view, true)).toEqual({ x: 800, y: 450 });
  });

  it("applies the reach gain of 1.18, so the edges need no stretching", () => {
    expect(HANDS.reachGain).toBe(1.18);
    expect(toView({ x: 0.6, y: 0.6 }, view, false).x).toBeCloseTo((0.5 + 0.1 * 1.18) * 1600, 6);
    expect(toView({ x: 0.6, y: 0.6 }, view, false).y).toBeCloseTo((0.5 + 0.1 * 1.18) * 900, 6);
    const edge = 0.5 + 0.5 / 1.18;
    expect(toView({ x: edge, y: edge }, view, false).x).toBeCloseTo(1600, 6);
    expect(edge).toBeLessThan(0.93);
  });

  it("clamps to the view", () => {
    expect(toView({ x: 1.2, y: -0.3 }, view, false)).toEqual({ x: 1600, y: 0 });
  });

  it("round-trips through fromView", () => {
    for (const mirror of [true, false]) {
      const back = toView(fromView({ x: 321, y: 654 }, view, mirror), view, mirror);
      expect(back.x).toBeCloseTo(321, 6);
      expect(back.y).toBeCloseTo(654, 6);
    }
  });
});

describe("pointer mapper", () => {
  it("settles on the point the finger aims at", () => {
    const out = settle(createPointerMapper(), fromView({ x: 400, y: 300 }, view, true), 0);
    expect(out.x).toBeCloseTo(400, 3);
    expect(out.y).toBeCloseTo(300, 3);
  });

  it("does not move inside the 4 px dead zone", () => {
    const mapper = createPointerMapper();
    const rest = settle(mapper, fromView({ x: 400, y: 300 }, view, true), 0);
    const moved = settle(mapper, fromView({ x: 403.5, y: 300 }, view, true), 2000);
    expect(moved).toEqual(rest);
  });

  it("follows past the dead zone, trailing by at most 4 px", () => {
    const mapper = createPointerMapper();
    settle(mapper, fromView({ x: 400, y: 300 }, view, true), 0);
    const moved = settle(mapper, fromView({ x: 460, y: 300 }, view, true), 2000);
    expect(moved.x).toBeGreaterThan(455.9);
    expect(moved.x).toBeLessThanOrEqual(460);
  });

  it("holds still under jitter", () => {
    const mapper = createPointerMapper();
    const seen: Point[] = [];
    for (let i = 0; i < 120; i++) {
      // A 5 px wobble in x and a 4 px wobble in y.
      const wobble = { x: 400 + (i % 2 ? 2.5 : -2.5), y: 300 + (i % 3 ? 2 : -2) };
      const p = mapper.map(fromView(wobble, view, true), i * 33, view, true);
      if (i >= 30) seen.push({ ...p });
    }
    let travel = 0;
    for (let i = 1; i < seen.length; i++) travel += Math.hypot(seen[i].x - seen[i - 1].x, seen[i].y - seen[i - 1].y);
    expect(travel).toBeLessThan(0.25);
  });

  it("removes a one-frame spike", () => {
    const mapper = createPointerMapper();
    const rest = settle(mapper, fromView({ x: 400, y: 300 }, view, true), 0);
    // 200 px is under the re-anchor distance, so the median has to catch it.
    const spike = mapper.map(fromView({ x: 600, y: 300 }, view, true), 2000, view, true);
    const after = mapper.map(fromView({ x: 400, y: 300 }, view, true), 2033, view, true);
    expect(spike).toEqual(rest);
    expect(after).toEqual(rest);
  });

  it("smooths a normal move instead of jumping", () => {
    const mapper = createPointerMapper();
    settle(mapper, fromView({ x: 400, y: 300 }, view, true), 0);
    // 300 px is under 25% of 1600.
    mapper.map(fromView({ x: 700, y: 300 }, view, true), 2000, view, true);
    const p = mapper.map(fromView({ x: 700, y: 300 }, view, true), 2033, view, true);
    expect(p.x).toBeGreaterThan(400);
    expect(p.x).toBeLessThan(700);
  });

  it("re-anchors at once on a move larger than 25% of the view width", () => {
    const mapper = createPointerMapper();
    settle(mapper, fromView({ x: 300, y: 300 }, view, true), 0);
    const p = mapper.map(fromView({ x: 300 + 0.26 * 1600, y: 300 }, view, true), 2000, view, true);
    expect(p.x).toBeCloseTo(300 + 0.26 * 1600, 6);
    expect(p.y).toBeCloseTo(300, 6);
  });
});
