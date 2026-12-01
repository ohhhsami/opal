import { describe, expect, it } from "vitest";
import { surface } from "../src/scene/objects/pets/mesher.ts";
import { ball, colourer, field, linear, pair, paint, part } from "../src/scene/objects/pets/sdf.ts";
import type { Form } from "../src/scene/objects/pets/form.ts";
import { hindLeg } from "../src/scene/objects/pets/legs.ts";
import { desk, rest, ROUND, stride } from "../src/scene/objects/pets/motion.ts";
import type { Motion } from "../src/scene/objects/pets/motion.ts";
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

describe("moving", () => {
  const gaits = ["trot", "waddle", "hop", "scurry", "amble", "stride", "glide"] as const;
  const turns = Array.from({ length: 64 }, (_, i) => (i / 64) * Math.PI * 2);

  it("stands still when it is not going anywhere", () => {
    for (const g of gaits) for (const p of turns) {
      const m = stride(g, p, 0);
      for (const v of [m.y, m.rise, m.pitch, m.roll, m.yaw, m.stretch, ...m.arms.flatMap((a) => [a.swing, a.out]), ...m.feet.flatMap((f) => [f.fore, f.lift])]) expect(v, g).toBeCloseTo(0, 9);
    }
    expect(rest().pen).toBe(0);
  });

  it("steps with its feet in turn on two legs, and in diagonal pairs on four", () => {
    for (const g of ["waddle", "scurry", "stride"] as const) {
      let both = 0;
      for (const p of turns) {
        const m = stride(g, p, 0.45);
        if (m.feet[0].lift > 0.001 && m.feet[1].lift > 0.001) both++;
        // A foot on the floor slides back under the body; a lifted one comes forward.
        expect(Math.min(m.feet[0].lift, m.feet[1].lift)).toBeGreaterThanOrEqual(0);
      }
      expect(both, g).toBe(0);
      expect(Math.max(...turns.map((p) => stride(g, p, 0.45).feet[0].lift))).toBeGreaterThan(0.02);
    }
    for (const p of turns) {
      const m = stride("trot", p, 0.45);
      // The right front leg goes forward with the left hind foot.
      if (Math.abs(Math.cos(p)) > 0.3) expect(Math.sign(m.arms[0].swing - m.arms[1].swing)).toBe(Math.sign(m.feet[1].fore - m.feet[0].fore));
    }
  });

  it("leaves the floor in a hop and in a run, never in a walk", () => {
    expect(Math.max(...turns.map((p) => stride("hop", p, 0.45).y))).toBeGreaterThan(0.1);
    expect(Math.max(...turns.map((p) => stride("trot", p, 1).y))).toBeGreaterThan(0.05);
    for (const g of ["trot", "waddle", "scurry"] as const) expect(Math.max(...turns.map((p) => stride(g, p, 0.44).y)), g).toBeLessThan(0.001);
  });

  it("writes at the board with its pen hand up, then stands back and looks round", () => {
    const reach = [1.75, 0.75] as const;
    let wrote = 0;
    let looked = 0;
    let before = desk(0, reach);
    for (let t = 0.02; t < ROUND * 2; t += 0.02) {
      const m = desk(t, reach);
      expect(m.pen).toBe(1);
      if (m.arms[1].swing > reach[0] * 0.8) wrote++;
      if (m.yaw < -1) looked++;
      // No jumps from one moment to the next, the turn of the round included.
      expect(Math.abs(m.yaw - before.yaw)).toBeLessThan(0.15);
      expect(Math.abs(m.arms[1].swing - before.arms[1].swing)).toBeLessThan(0.2);
      before = m;
    }
    expect(wrote).toBeGreaterThan(looked * 2);
    expect(looked).toBeGreaterThan(50);
  });

  it("gives every species limbs of its own that reach the floor", () => {
    for (const s of SPECIES) {
      const f = FORMS[s]();
      expect(field(f.feet.parts)(f.feet.tip[0], 0.03, f.feet.tip[2] - 0.08), s).toBeLessThan(0);
      expect(field(f.arms.parts)(...f.arms.pivot) < 0.12, s).toBe(true);
    }
  });

  it("keeps its hind legs joined to the trunk all through a run", () => {
    // How deep the leg sinks into the trunk: below zero, the two solids overlap.
    const depth = (f: Form, m: Motion) => {
      const leg = hindLeg(f.feet, 1, { pitch: m.pitch, roll: m.roll, y: 0.12 + m.rise, base: 0.12 }, m.stand, m.feet[0]);
      const trunk = field(f.parts);
      const foot = field(f.feet.parts);
      const [cp, sp, ct, st] = [Math.cos(m.pitch), Math.sin(m.pitch), Math.cos(leg.turn), Math.sin(leg.turn)];
      let least = 1;
      for (let x = 0.04; x <= 0.36; x += 0.02) for (let y = 0; y <= 0.56; y += 0.02) for (let z = -0.42; z <= 0.22; z += 0.02) {
        // Into the trunk's frame (roll left out: it is small, and the same for the leg), then into the leg's.
        const ty = y - 0.12 - m.rise;
        const dT = trunk(x, ty * cp + z * sp + 0.12, -ty * sp + z * cp);
        if (dT > 0.04) continue;
        const [lx, ly, lz] = [x - leg.at[0], y - leg.at[1], z - leg.at[2]];
        const p = f.feet.pivot;
        least = Math.min(least, Math.max(dT, foot(lx + p[0], (ly * ct + lz * st) / leg.tall + p[1], -ly * st + lz * ct + p[2])));
      }
      return least;
    };
    for (const s of SPECIES) {
      const f = FORMS[s]();
      for (const pace of [0.5, 1]) for (let i = 0; i < 8; i++) {
        const m = { ...stride(f.gait, (i / 8) * Math.PI * 2, pace), roll: 0 };
        expect(depth(f, m), `${s} at ${pace}, ${i}/8`).toBeLessThan(0);
      }
    }
  });
});
