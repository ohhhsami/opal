import { describe, expect, it } from "vitest";
import { ARRIVAL_S, arrivalAt, BEATS, SLING, STORK_SCALE } from "../src/engine/arrival.ts";
import { Living } from "../src/engine/living.ts";

const land = { x: 0, z: 1.15 };

describe("the stork's arrival", () => {
  it("flies in from out of sight, lets go square over the landing place, and leaves out of sight", () => {
    const first = arrivalAt(0, land).stork;
    expect(first.x).toBeLessThan(-5);
    expect(first.y).toBeGreaterThan(3);
    expect(first.carrying).toBe(true);
    const over = arrivalAt(BEATS.drop - 0.01, land).stork;
    // Beak along +x: the sling hangs right over the place.
    expect(over.heading).toBeCloseTo(Math.PI / 2, 2);
    expect(over.x + SLING[2] * STORK_SCALE).toBeCloseTo(land.x, 5);
    expect(arrivalAt(BEATS.drop + 0.01, land).stork.carrying).toBe(false);
    const last = arrivalAt(BEATS.away - 0.01, land).stork;
    expect(last.x).toBeGreaterThan(5);
    expect(arrivalAt(BEATS.away, land).stork.shown).toBe(false);
  });

  it("drops the egg from the sling to the floor, and hatches it after", () => {
    const fell = arrivalAt(BEATS.drop, land);
    const stork = arrivalAt(BEATS.drop - 0.001, land).stork;
    expect(fell.egg.shown).toBe(true);
    expect(fell.egg.y).toBeCloseTo(stork.y + SLING[1] * STORK_SCALE, 1);
    expect(arrivalAt(BEATS.land, land).egg.y).toBeCloseTo(0, 5);
    let lowest = Infinity;
    for (let s = 0; s <= ARRIVAL_S; s += 0.01) {
      const f = arrivalAt(s, land);
      if (f.egg.shown) lowest = Math.min(lowest, f.egg.y);
      expect(Number.isFinite(f.stork.x + f.stork.y + f.egg.y + f.egg.tilt + f.pet + f.hop)).toBe(true);
      expect(f.egg.y).toBeGreaterThanOrEqual(0);
      if (s < BEATS.hatch) expect(f.pet).toBe(0);
    }
    expect(lowest).toBeCloseTo(0, 5);
    expect(arrivalAt(BEATS.hatch + 0.4, land).pet).toBeGreaterThan(1);
    expect(arrivalAt(ARRIVAL_S, land).pet).toBe(1);
    expect(arrivalAt(ARRIVAL_S, land).shell).toBe(1);
  });

  it("holds the newcomer where its egg fell, then lets it go about its life", () => {
    const living = new Living();
    const at = new Map();
    living.sync([{ id: "hatchling:a", kind: "hatchling", label: "" }, { id: "hatchling:b", kind: "hatchling", label: "" }], at);
    living.hold = "hatchling:a";
    for (let i = 0; i < 90; i++) living.step(1 / 30, false, at);
    const p = { ...living.life.pose("hatchling:a")! };
    expect(p.x).toBeCloseTo(living.landing().x, 5);
    expect(p.z).toBeCloseTo(living.landing().z, 5);
    living.letGo();
    for (let i = 0; i < 30 * 20; i++) living.step(1 / 30, false, at);
    const q = living.life.pose("hatchling:a")!;
    let moved = 0;
    for (let i = 0; i < 30 * 20; i++) { living.step(1 / 30, false, at); moved = Math.max(moved, Math.hypot(q.x - p.x, q.z - p.z)); }
    expect(moved).toBeGreaterThan(0.3);
  });
});
