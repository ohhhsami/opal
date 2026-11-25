import { describe, expect, it } from "vitest";
import { surface } from "../src/scene/objects/pets/mesher.ts";
import { ball, colourer, field, linear, pair, paint, part } from "../src/scene/objects/pets/sdf.ts";
import { FORMS } from "../src/scene/objects/pets/sculpt.ts";
import { SPECIES, speciesFor } from "../src/types.ts";

describe("sculpting", () => {
  it("meshes a ball onto its surface, facing outward", () => {
    const s = surface(ball([0, 0, 0], 0.5), [-0.7, -0.7, -0.7], [0.7, 0.7, 0.7], 0.05);
    expect(s.indices.length).toBeGreaterThan(600);
    for (let i = 0; i < s.positions.length; i += 3) expect(Math.hypot(s.positions[i]!, s.positions[i + 1]!, s.positions[i + 2]!)).toBeCloseTo(0.5, 2);
    for (let i = 0; i < s.indices.length; i += 3) {
      const [a, b, c] = [s.indices[i]! * 3, s.indices[i + 1]! * 3, s.indices[i + 2]! * 3];
      const p = (o: number, k: number) => s.positions[o + k]!;
      const u = [p(b, 0) - p(a, 0), p(b, 1) - p(a, 1), p(b, 2) - p(a, 2)];
      const v = [p(c, 0) - p(a, 0), p(c, 1) - p(a, 1), p(c, 2) - p(a, 2)];
      const n = [u[1]! * v[2]! - u[2]! * v[1]!, u[2]! * v[0]! - u[0]! * v[2]!, u[0]! * v[1]! - u[1]! * v[0]!];
      expect(n[0]! * p(a, 0) + n[1]! * p(a, 1) + n[2]! * p(a, 2)).toBeGreaterThan(0);
    }
  });

  it("mirrors a pair and paints over a solid", () => {
    const parts = [part(ball([0, 0, 0], 0.3), "#ff0000"), pair(ball([0.4, 0, 0], 0.1), "#0000ff", 0.02)];
    const d = field(parts);
    expect(d(0.4, 0, 0)).toBeLessThan(0);
    expect(d(-0.4, 0, 0)).toBeLessThan(0);
    const out = new Float32Array(3);
    colourer(parts, [paint(ball([0, 0.3, 0], 0.1), "#ffffff", 0.01)])(0, 0.3, 0, out, 0);
    expect([...out]).toEqual(linear("#ffffff"));
    colourer(parts, [])(-0.5, 0, 0, out, 0);
    expect(out[2]).toBeCloseTo(1, 3);
  });
});

describe("species", () => {
  it("every species has a form that stands on the floor", () => {
    for (const s of SPECIES) {
      const d = field(FORMS[s]().parts);
      expect(d(0, 0.3, 0), s).toBeLessThan(0);
      expect(d(0, -0.05, 0), s).toBeGreaterThan(0);
    }
  });

  it("a hatchling is always the same creature, and eggs differ", () => {
    expect(speciesFor("e_1:h_first")).toBe(speciesFor("e_1:h_first"));
    expect(new Set(Array.from({ length: 60 }, (_, i) => speciesFor(`e_${i}:h_first`))).size).toBeGreaterThan(6);
  });
});
