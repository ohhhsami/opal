import { describe, expect, it } from "vitest";
import type { BufferGeometry } from "three/webgpu";
import type { Form } from "../src/scene/objects/pets/form.ts";
import { hindLeg } from "../src/scene/objects/pets/legs.ts";
import { meet } from "../src/scene/objects/pets/mesher.ts";
import { MONSTERS } from "../src/scene/objects/pets/monsters/index.ts";
import { stride } from "../src/scene/objects/pets/motion.ts";
import type { Motion } from "../src/scene/objects/pets/motion.ts";
import { sculptForm } from "../src/scene/objects/pets/sculpt.ts";
import { field } from "../src/scene/objects/pets/sdf.ts";
import { SPECIES } from "../src/types.ts";

const STAGES = [1, 2, 3, 4];
const lines = Object.entries(MONSTERS);

/** How a mesh holds together: edges that do not close, and how many separate pieces it is in. */
function shapeOf(g: BufferGeometry): { points: number; open: number; pieces: number } {
  const index = g.getIndex()!.array;
  const points = g.getAttribute("position").count;
  const edges = new Map<number, number>();
  const root = Array.from({ length: points }, (_, i) => i);
  const find = (i: number): number => {
    while (root[i] !== i) i = root[i] = root[root[i]!]!;
    return i;
  };
  for (let i = 0; i < index.length; i += 3) for (let k = 0; k < 3; k++) {
    const [a, b] = [index[i + k]!, index[i + ((k + 1) % 3)]!];
    const key = Math.min(a, b) * points + Math.max(a, b);
    edges.set(key, (edges.get(key) ?? 0) + 1);
    root[find(a)] = find(b);
  }
  let open = 0;
  // A closed surface shares every edge between two faces, or four where two sheets touch.
  for (const n of edges.values()) if (n % 2) open++;
  const used = new Set<number>();
  for (const v of index) used.add(find(v));
  return { points, open, pieces: used.size };
}

describe("the Monsters pack", () => {
  it("has at least twenty lines, each with a name, an element and a colour of its own", () => {
    expect(lines.length).toBeGreaterThanOrEqual(20);
    for (const [ref, m] of lines) {
      expect(ref, ref).toMatch(/^[a-z]+$/);
      expect(m.info.name.toLowerCase(), ref).toBe(ref);
      expect(m.info.colour, ref).toMatch(/^#[0-9A-F]{6}$/i);
      expect((SPECIES as readonly string[]).includes(ref), ref).toBe(false);
    }
    for (const key of ["name", "element", "colour"] as const) expect(new Set(lines.map(([, m]) => m.info[key])).size, key).toBe(lines.length);
  });

  it.each(lines)("%s sculpts to one closed surface at every stage, inside its box, in reasonable time", (ref, m) => {
    for (const stage of STAGES) {
      const began = performance.now();
      const s = sculptForm(m.form(stage));
      const took = performance.now() - began;
      for (const [name, g] of Object.entries({ body: s.body, head: s.head, tail: s.tail, arm: s.arm, foot: s.foot })) {
        if (!g) continue;
        const shape = shapeOf(g);
        const at = `${ref} ${stage} ${name}`;
        expect(shape.points, at).toBeGreaterThan(200);
        // A surface cut off by the side of its box is left open there, so this is also what keeps it inside.
        expect(shape.open, at).toBe(0);
        expect(shape.pieces, `${at}: a bit floats free`).toBe(1);
      }
      // A limb with no parts is a limb the body does not have: a cocoon, a fish, a shade.
      const f = m.form(stage);
      expect(!!s.arm, `${ref} ${stage}`).toBe(f.arms.parts.length > 0);
      expect(!!s.foot, `${ref} ${stage}`).toBe(f.feet.parts.length > 0);
      expect(!!s.head, `${ref} ${stage}`).toBe(!!f.head);
      // One that goes on four legs has a head that turns on its neck.
      if (f.gait === "trot" || f.gait === "amble") expect(!!f.head, `${ref} ${stage}`).toBe(true);
      expect(took, `${ref} ${stage} took ${Math.round(took)} ms`).toBeLessThan(8000);
    }
  }, 60000);

  it.each(lines)("%s stands on the floor with its face on its surface and limbs that reach", (ref, m) => {
    for (const stage of STAGES) {
      const f = m.form(stage);
      const at = `${ref} ${stage}`;
      const d = field([...f.parts, ...(f.head?.parts ?? [])]);
      // Something of it is on the floor (its feet, or its body where it has none) unless it hangs in the air,
      // and nothing of it goes through the floor.
      const whole = field([...f.parts, ...(f.head?.parts ?? []), ...f.feet.parts, ...f.arms.parts]);
      let down = false;
      for (let x = -0.5; x <= 0.5; x += 0.05) for (let z = -0.6; z <= 0.5; z += 0.05) {
        if (whole(x, 0.04, z) < 0) down = true;
        expect(whole(x, -0.05, z), at).toBeGreaterThan(0);
      }
      expect(down || (f.tune?.hover ?? 0) > 0, at).toBe(true);
      // Each eye and the mouth meet the surface from the front, on the front of it.
      for (const [x, y] of [[f.eyes.x, f.eyes.y], [-f.eyes.x, f.eyes.y], ...(f.mouth === undefined ? [] : [[0, f.mouth]])] as [number, number][]) {
        const p = meet(d, [x, y, 1.2], [0, 0, -1]);
        expect(p, at).not.toBeNull();
        expect(p![2], at).toBeGreaterThan(0.1);
      }
      // Its head is inside the box its body is sculpted in: the usual one, or a taller one of its own.
      expect(f.top, at).toBeLessThanOrEqual(f.boxes?.body[1][1] ?? 1.44);
      if (f.feet.parts.length) expect(field(f.feet.parts)(f.feet.tip[0], 0.03, f.feet.tip[2] - 0.08), at).toBeLessThan(0);
      if (f.arms.parts.length) expect(field(f.arms.parts)(...f.arms.pivot), at).toBeLessThan(0.12);
      expect(f.wing.at[2], at).toBeLessThan(0);
    }
  });

  it.each(lines)("%s grows through three different forms and keeps its colour", (ref, m) => {
    // What a form is made of, as far as growing goes: how many solids, and how high it stands.
    const made = (f: Form) => `${f.parts.length + (f.head?.parts.length ?? 0) + (f.tail?.parts.length ?? 0)}/${f.top.toFixed(2)}/${f.gait}`;
    const forms = STAGES.map((s) => m.form(s));
    expect(new Set(forms.slice(0, 3).map(made)).size, ref).toBe(3);
    expect(forms[2]!.top, ref).toBeGreaterThan(forms[0]!.top);
    // The grown one keeps the newborn's colour: the one the picker shows is on it at every stage.
    for (const f of forms) expect([...f.parts, ...(f.head?.parts ?? [])].some((p) => p.color === m.info.colour), ref).toBe(true);
  });

  it.each(lines)("%s keeps its hind legs joined to the trunk all through a run", (ref, m) => {
    // How deep the leg sinks into the trunk: below zero, the two solids overlap.
    const depth = (f: Form, mo: Motion) => {
      const leg = hindLeg(f.feet, 1, { pitch: mo.pitch, roll: mo.roll, y: 0.12 + mo.rise, base: 0.12 }, mo.stand, mo.feet[0]);
      const trunk = field(f.parts);
      const foot = field(f.feet.parts);
      const [cp, sp, ct, st] = [Math.cos(mo.pitch), Math.sin(mo.pitch), Math.cos(leg.turn), Math.sin(leg.turn)];
      let least = 1;
      for (let x = 0.04; x <= 0.36; x += 0.02) for (let y = 0; y <= 0.56; y += 0.02) for (let z = -0.42; z <= 0.3; z += 0.02) {
        const ty = y - 0.12 - mo.rise;
        const dT = trunk(x, ty * cp + z * sp + 0.12, -ty * sp + z * cp);
        if (dT > 0.04) continue;
        const [lx, ly, lz] = [x - leg.at[0], y - leg.at[1], z - leg.at[2]];
        const p = f.feet.pivot;
        least = Math.min(least, Math.max(dT, foot(lx + p[0], (ly * ct + lz * st) / leg.tall + p[1], -ly * st + lz * ct + p[2])));
      }
      return least;
    };
    for (const stage of STAGES) {
      const f = m.form(stage);
      if (!f.feet.parts.length) continue;
      for (const pace of [0.5, 1]) for (let i = 0; i < 8; i++) {
        const mo = { ...stride(f.gait, (i / 8) * Math.PI * 2, pace), roll: 0 };
        expect(depth(f, mo), `${ref} ${stage} at ${pace}, ${i}/8`).toBeLessThan(0);
      }
    }
  });
});
