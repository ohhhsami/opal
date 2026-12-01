// Moonlet, moon: a little bat that leans on a moon of its own, and both of them wax. The newborn has a sliver
// behind it and a sliver on its belly; the grown one a fat crescent curling over its head, and at the last a full belly.
import type { Form, Limb } from "../form.ts";
import { ball, limb, paint, paintPair, pair, part } from "../sdf.ts";
import type { Paint, Part, V3 } from "../sdf.ts";
import { cheeks, dumpling, line, stubFeet, TALL } from "./kit.ts";
import { arc, both, minus, rightOf, tube } from "./shapes.ts";

const NIGHT = "#3346C9";
const MOON = "#FFE08A";
const PALE = "#FFF6CC";
const INNER = "#B9A6FF";
const NOSE = "#FF8FB8";

/** The crescent behind it: rooted in its back, fattest at its side, curling to a point over its head. */
function crescent(c: V3, r: number, fat: number, root: V3): Part {
  const points = [root, ...arc(c, r, (-96 * Math.PI) / 180, (80 * Math.PI) / 180, 15)];
  const n = points.length;
  return part(tube(points, (t) => (t < 1 / n ? fat * 0.7 : Math.max(0.016, fat * Math.sin(Math.PI * (0.16 + 0.84 * t)) ** 0.8))), MOON, 0.03);
}
/** The moon on its belly, as far through its month as it is: 0 a sliver, 1 full. */
function phase(y: number, z: number, r: number, lit: number): Paint[] {
  const disc = ball([0, y, z], [r, r, 0.14]);
  if (lit >= 1) return [paint(disc, MOON, 0.012)];
  if (lit === 0.5) return [paint(both(disc, rightOf(0)), MOON, 0.012)];
  const bite = ball([lit < 0.5 ? -r * 0.55 : -r * 1.45, y, z], [r * 1.02, r * 1.02, 0.2]);
  return [paint(minus(disc, bite), MOON, 0.012)];
}
/** A bat's ears: very big, wide at the root, pale inside. And a small snub nose. */
const batFace = (y: number, k: number, nose: number, z: number): { solid: Part[]; inner: Paint } => ({
  solid: [pair(limb([0.2, y, 0], [0.34 * k + 0.02, y + 0.3 * k, -0.03], 0.14 * k, 0.035), NIGHT, 0.045), part(ball([0, nose, z], [0.05, 0.04, 0.04]), NOSE, 0.012)],
  inner: paintPair(ball([0.27 * k, y + 0.13 * k, 0.07], [0.06 * k, 0.13 * k, 0.05], [0, 0, -0.45]), INNER, 0.012),
});
/** Wings for arms: a dark web held down at its side, scalloped along the edge. */
const wings = (at: V3, k: number): Limb => ({
  pivot: at,
  tip: [at[0] + 0.14 * k, at[1] - 0.3 * k, at[2]],
  reach: [0.4, 1.55],
  parts: [part(ball([at[0] + 0.06 * k, at[1] - 0.14 * k, at[2] - 0.02], [0.036, 0.2 * k, 0.15 * k], [0, 0, 0.36]), INNER, 0.025), part(limb([at[0] - 0.01, at[1], at[2] + 0.06], [at[0] + 0.14 * k, at[1] - 0.3 * k, at[2] + 0.08], 0.04, 0.022), NIGHT, 0.02)],
});

const baby = (): Form => {
  const d = dumpling(NIGHT);
  const f = batFace(0.64, 0.62, 0.43, 0.3);
  return {
    parts: [...d.parts, ...f.solid, crescent([0.07, 0.4, -0.2], 0.385, 0.05, [0, 0.12, -0.1])],
    gait: "waddle",
    arms: wings([0.24, 0.32, 0], 0.55),
    feet: d.feet,
    paints: [...phase(0.2, 0.17, 0.085, 0.2), f.inner, d.cheek],
    eyes: { ...d.eyes, y: 0.5, r: 0.054 },
    mouth: 0.37,
    wing: d.wing,
    top: 0.86,
  };
};

const bat = (tall: number, k: number, c: V3, r: number, fat: number, lit: number, charm: boolean): Form => {
  const f = batFace(0.82 + tall, k, 0.6 + tall, 0.31);
  const tip: V3 = [c[0] + r * Math.cos((80 * Math.PI) / 180), c[1] + r * Math.sin((80 * Math.PI) / 180), c[2]];
  return {
    parts: [part(ball([0, 0.27 + tall / 2, -0.02], [0.24, 0.27 + tall / 2, 0.23]), NIGHT), part(ball([0, 0.63 + tall, 0.04], [0.32, 0.28, 0.28]), NIGHT, 0.06), ...f.solid, crescent(c, r, fat, [0, 0.17, -0.14])],
    gait: "waddle",
    arms: wings([0.24, 0.46 + tall * 0.7, 0], 0.85 + tall * 2),
    feet: stubFeet(0.12, MOON, 0.12),
    paints: [...phase(0.27 + tall / 2, 0.2, 0.12 + tall * 0.15, lit), f.inner, cheeks(0.23, 0.55 + tall, 0.21)],
    eyes: { x: 0.145, y: 0.67 + tall, r: 0.056 },
    mouth: 0.54 + tall,
    ...(charm ? { tail: { pivot: tip, parts: [part(limb([0, 0.01, 0], [0, -0.07, 0.01], 0.022, 0.02), MOON), part(ball([0, -0.115, 0.01], 0.052), PALE, 0.012)], paints: [], speed: 5.5, swing: 0.3 } } : {}),
    wing: { at: [0.16, 0.44 + tall * 0.6, -0.14] },
    top: 0.82 + tall + 0.3 * k + 0.04,
  };
};

/** Grown, it is slight and tall, with a ruff at its throat, and its wings hang round it to the floor like a cloak. */
const cloaked = (crowned: boolean): Form => {
  const f = batFace(1.06, 1.2, 0.84, 0.31);
  const shoulder: V3 = [0.2, 0.64, 0];
  return {
    parts: [
      part(ball([0, 0.36, -0.02], [0.2, 0.35, 0.2]), NIGHT),
      part(ball([0, 0.64, 0.05], [0.21, 0.1, 0.17]), INNER, 0.05),
      part(ball([0, 0.88, 0.04], [0.3, 0.26, 0.27]), NIGHT, 0.06),
      ...f.solid,
      crescent([0.04, 0.72, -0.28], 0.46, crowned ? 0.1 : 0.09, [0, 0.2, -0.14]),
    ],
    gait: "waddle",
    arms: {
      pivot: shoulder,
      tip: [0.5, 0.06, 0.04],
      reach: [0.4, 1.55],
      parts: [part(ball([0.36, 0.34, -0.02], [0.04, 0.35, 0.21], [0, 0, 0.44]), INNER, 0.025), part(limb([0.2, 0.64, 0.07], [0.52, 0.06, 0.09], 0.045, 0.022), NIGHT, 0.02)],
    },
    feet: stubFeet(0.1, MOON, 0.12),
    paints: [...phase(0.36, 0.2, 0.12, crowned ? 1 : 0.8), f.inner, cheeks(0.23, 0.8, 0.21)],
    eyes: { x: 0.145, y: 0.92, r: 0.056 },
    mouth: 0.78,
    wing: { at: [0.14, 0.52, -0.14] },
    boxes: { body: TALL, arm: [[-0.05, -0.06, -0.42], [0.8, 0.98, 0.42]] },
    top: 1.46,
  };
};

export const moonlet = line({ name: "Moonlet", element: "moon", colour: NIGHT }, baby, () => bat(0, 0.9, [0.08, 0.54, -0.27], 0.43, 0.075, 0.5, false), cloaked);
