// What Opal acts out when something is connected (plan/48-onboarding.md): each begins and ends as the ball, and
// no piece leaves the picture it is drawn in.
import { describe, expect, it } from "vitest";
import { ADDS, CUTS, LEAVING, LENGTH, pose } from "../src/genesis/acts.ts";
import type { Act, Part } from "../src/genesis/acts.ts";
import { REACH } from "../src/genesis/shapes.ts";

const ACTS = Object.keys(LENGTH) as Act[];
/** A piece that is there at all: one of no size takes up nothing. */
const there = (p: Part): boolean => p.round > 0 || p.hx > 0 || p.hy > 0;
const moments = (act: Act): number[] => Array.from({ length: 117 }, (_, i) => (LENGTH[act] * i) / 116);

describe("what Opal acts out", () => {
  it.each(ACTS)("%s begins and ends as the ball alone", (act) => {
    for (const time of [0, LENGTH[act]]) {
      const at = pose(act, time);
      const parts = at.add.filter(there);
      expect(parts).toHaveLength(1);
      expect(parts[0]).toMatchObject({ x: 0, y: 0, hx: 0, hy: 0, round: 1 });
      expect(parts[0]!.band).toBeGreaterThanOrEqual(1);
      expect(at.cut.filter(there)).toHaveLength(0);
      expect(at.formed).toBe(0);
    }
  });

  it.each(ACTS)("%s keeps to the pieces there is room for, inside the picture", (act) => {
    for (const time of moments(act)) {
      const at = pose(act, time);
      expect(at.add.length).toBeLessThanOrEqual(ADDS);
      expect(at.cut.length).toBeLessThanOrEqual(CUTS);
      expect(at.formed).toBeGreaterThanOrEqual(0);
      expect(at.formed).toBeLessThanOrEqual(1);
      expect(at.goo).toBeGreaterThan(0);
      for (const p of at.add.filter(there)) {
        for (const v of Object.values(p)) expect(Number.isFinite(v)).toBe(true);
        expect(Math.hypot(Math.abs(p.x) + p.hx, Math.abs(p.y) + p.hy) + p.round).toBeLessThan(REACH);
      }
    }
  });

  it.each(ACTS)("%s goes back the way it came", (act) => {
    const out = pose(act, 0.4), back = pose(act, LENGTH[act] - (0.4 * LEAVING) / 1.1);
    expect(back.formed).toBeCloseTo(out.formed, 5);
    expect(back.goo).toBeCloseTo(out.goo, 5);
  });

  it("turns the clock's short hand twice, a day and a night", () => {
    const angle = (time: number): number => pose("clock", time).add[2]!.turn;
    let turned = 0, last = angle(1.2);
    for (let time = 1.2; time <= LENGTH.clock - LEAVING - 0.2; time += 0.01) {
      let step = angle(time) - last;
      if (step > Math.PI) step -= Math.PI * 2;
      if (step < -Math.PI) step += Math.PI * 2;
      turned -= step;
      last = angle(time);
    }
    // Most of both turns falls while the clock holds its shape.
    expect(turned / (Math.PI * 2)).toBeGreaterThan(1.7);
    expect(turned / (Math.PI * 2)).toBeLessThanOrEqual(2);
    // Both hands point up as it begins and as it ends.
    for (const time of [0.8, LENGTH.clock - 0.7]) expect(Math.sin(angle(time))).toBeCloseTo(1, 3);
  });
});
