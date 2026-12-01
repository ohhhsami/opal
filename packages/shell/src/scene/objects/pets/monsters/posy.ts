// Posy, bloom: a lamb with a flower growing in its wool. The newborn has a bud on its head and a bud on its
// tail; both open as it grows, and the grown one's head is crowned with petals.
import type { Box, Form } from "../form.ts";
import { ball, limb, paint, paintPair, pair, part } from "../sdf.ts";
import type { Paint, Part, V3 } from "../sdf.ts";
import { BODY, cheeks, dumpling, fourLegs, line, muzzle, NOSED, sitting } from "./kit.ts";
import { tube } from "./shapes.ts";

const WOOL = "#FFF1D6";
const FACE = "#FFD3C4";
const PETAL = "#FF5C9A";
const BLUSH = "#FFC0DA";
const STEM = "#4FC46A";
const HEART = "#FFF3A6";
const BESIDE: Box = [[-0.3, -0.2, -0.45], [0.7, 0.7, 0.45]];

/** A petal standing at `c`, leaning out from the middle of the flower by `lean`, round the stem by `turn`. */
const petal = (c: V3, turn: number, lean: number, long: number, wide: number, out: number): Part => {
  const [sx, sz] = [Math.sin(turn), Math.cos(turn)];
  return part(ball([c[0] + sx * out, c[1] + long * 0.75, c[2] + sz * out], [wide, long, 0.036], [lean, turn, 0]), PETAL, 0.02);
};
/** The stem its tail is, out to its right and round to the front, and the flower on the end: 0 a bud, 1 open. */
function tulip(open: number, k: number, pivot: V3): NonNullable<Form["tail"]> {
  const at: V3 = [0.4 * k, 0.11 * k, 0.2 * k];
  const head: V3 = [at[0], at[1] + 0.08, at[2]];
  const parts: Part[] = [part(tube([[0, 0, 0.02], [0.18 * k, -0.03, 0], [0.33 * k, -0.01, 0.1 * k], at], 0.04), STEM), part(ball([at[0], at[1] + 0.03, at[2]], [0.062, 0.045, 0.062]), STEM, 0.02)];
  const paints: Paint[] = [];
  if (open <= 0) {
    parts.push(part(limb(head, [head[0], head[1] + 0.09, head[2]], 0.062, 0.022), STEM, 0.03));
    paints.push(paint(ball([head[0], head[1] + 0.11, head[2]], 0.055), PETAL, 0.03));
  } else {
    const n = open < 1 ? 3 : 5;
    if (open < 1) parts.push(part(ball([head[0], head[1] + 0.07, head[2]], [0.078, 0.095, 0.078]), PETAL, 0.03));
    else parts.push(part(ball([head[0], head[1] + 0.05, head[2]], [0.06, 0.05, 0.06]), HEART, 0.02));
    for (let i = 0; i < n; i++) parts.push(petal(head, (i / n) * Math.PI * 2 + 0.3, open < 1 ? 0.1 : 0.5, open < 1 ? 0.085 : 0.1, open < 1 ? 0.06 : 0.066, open < 1 ? 0.035 : 0.075));
    paints.push(paint(ball([head[0], head[1] + (open < 1 ? 0.2 : 0.19), head[2]], [0.2, 0.06, 0.2]), BLUSH, 0.05));
    if (open >= 1) paints.push(paint(ball([head[0], head[1] + 0.07, head[2]], 0.055), HEART, 0.02));
  }
  return { pivot, parts, paints, speed: 1.6, swing: 0.12 };
}
/** The flower on its head: petals standing in its wool, shut together at first and spread once it has grown. */
function crown(y: number, open: number, k: number, z = 0): { solid: Part[]; inner: Paint[] } {
  const petals = open < 1 ? [[0, 0.13], [0.5, 0.115]] : [[0, 0.15], [0.62, 0.14], [1.2, 0.115]];
  const solid: Part[] = [];
  const inner: Paint[] = [];
  for (const [a, long] of petals) {
    const [x, h] = [Math.sin(a!) * (0.08 + long! * 0.55) * k, y - 0.05 + Math.cos(a!) * (0.08 + long! * 0.55) * k];
    const shape = ball([x, h, z - 0.02], [0.075 * k, long! * k, 0.05], [0, 0, -a!]);
    solid.push(a ? pair(shape, PETAL, 0.035) : part(shape, PETAL, 0.035));
    const light = ball([x, h + 0.01, z + 0.025], [0.036 * k, long! * 0.62 * k, 0.03], [0, 0, -a!]);
    inner.push(a ? paintPair(light, BLUSH, 0.014) : paint(light, BLUSH, 0.014));
  }
  return { solid, inner };
}
/** A lamb's head: a smooth face in a cap of curls, ears out to the sides, a soft muzzle. */
const lamb = (y: number, k: number, z = 0): { solid: Part[]; inner: Paint } => ({
  solid: [
    part(ball([0, y, z + 0.05], [0.3 * k, 0.26 * k, 0.27 * k]), FACE, 0.06),
    // Curls: a cap of them over its head and down behind its cheeks.
    part(ball([0, y + 0.13 * k, z - 0.06], [0.31 * k, 0.2 * k, 0.26 * k]), WOOL, 0.04),
    part(ball([0, y + 0.25 * k, z + 0.1], 0.115 * k), WOOL, 0.035),
    pair(ball([0.15 * k, y + 0.24 * k, z + 0.07], 0.11 * k), WOOL, 0.035),
    pair(ball([0.27 * k, y + 0.12 * k, z - 0.02], 0.11 * k), WOOL, 0.035),
    pair(ball([0.4 * k, y + 0.0 * k, z + 0.02], [0.14 * k, 0.065 * k, 0.075 * k], [0, 0, -0.4]), FACE, 0.035),
    ...muzzle(y - 0.075 * k, z + 0.05 + 0.25 * k, WOOL, PETAL, k),
  ],
  inner: paintPair(ball([0.41 * k, y - 0.005 * k, z + 0.07], [0.09 * k, 0.035 * k, 0.04], [0, 0, -0.4]), BLUSH, 0.012),
});
/** Curls on its body. */
const fleece = (): Part[] => [pair(ball([0.16, 0.36, -0.08], 0.13), WOOL, 0.04), pair(ball([0.12, 0.2, -0.17], 0.13), WOOL, 0.04), part(ball([0, 0.42, -0.16], 0.14), WOOL, 0.04), part(ball([0, 0.4, 0.13], [0.15, 0.1, 0.1]), WOOL, 0.04)];

const baby = (): Form => {
  const d = dumpling(WOOL, PETAL);
  const f = lamb(0.45, 0.92);
  return {
    parts: [d.parts[0]!, ...f.solid, part(limb([0, 0.72, 0.0], [0, 0.84, -0.01], 0.06, 0.022), PETAL, 0.03)],
    gait: "scurry",
    arms: d.arms,
    feet: d.feet,
    paints: [f.inner, cheeks(0.2, 0.39, 0.22, 0.045)],
    eyes: { x: 0.13, y: 0.47, r: 0.05 },
    mouth: 0.36,
    tail: tulip(0, 0.92, [0, 0.1, -0.16]),
    wing: d.wing,
    boxes: { body: BODY, tail: BESIDE },
    top: 0.86,
  };
};

const sat = (open: number, k: number): Form => {
  const { body, ...legs } = sitting(WOOL, PETAL, FACE);
  const f = lamb(0.65, 1);
  const c = crown(0.94, open, 1);
  return {
    ...legs,
    parts: [...body, ...fleece()],
    head: { pivot: [0, 0.45, 0], parts: [...f.solid, ...c.solid] },
    paints: [f.inner, ...c.inner, cheeks(0.22, 0.58, 0.24, 0.05)],
    eyes: { x: 0.14, y: 0.68, r: 0.047 },
    mouth: 0.55,
    tail: tulip(open, k, [0, 0.12, -0.2]),
    wing: { at: [0.16, 0.42, -0.14] },
    boxes: { body: BODY, tail: BESIDE },
    top: 0.94 + (open < 1 ? 0.2 : 0.24),
  };
};

/** Grown, it stands on four legs in a full fleece, with the flower open on its head and on its tail. */
const ewe = (crowned: boolean): Form => {
  const f = lamb(0.63, 1, 0.22);
  const c = crown(0.92, 1, crowned ? 1.12 : 1, 0.2);
  return {
    ...fourLegs(FACE, PETAL, 0.15, 0.26, 0.13, -0.27, 0.066),
    parts: [
      part(ball([0, 0.43, -0.1], [0.28, 0.25, 0.36]), WOOL),
      pair(ball([0.2, 0.51, 0.02], 0.14), WOOL, 0.04),
      pair(ball([0.23, 0.43, -0.2], 0.15), WOOL, 0.04),
      pair(ball([0.13, 0.31, -0.34], 0.14), WOOL, 0.04),
      part(ball([0, 0.66, -0.1], [0.2, 0.12, 0.26]), WOOL, 0.04),
      part(ball([0, 0.51, -0.42], 0.17), WOOL, 0.04),
      part(ball([0, 0.35, 0.14], [0.17, 0.13, 0.1]), WOOL, 0.04),
    ],
    head: { pivot: [0, 0.49, 0.14], parts: [...f.solid, ...c.solid] },
    paints: [f.inner, ...c.inner, cheeks(0.22, 0.56, 0.46, 0.05)],
    eyes: { x: 0.14, y: 0.66, r: 0.047 },
    mouth: 0.53,
    tail: tulip(1, crowned ? 1.1 : 1, [0, 0.33, -0.4]),
    wing: { at: [0.2, 0.55, -0.12] },
    boxes: { body: BODY, head: NOSED, tail: BESIDE },
    top: 1.23,
  };
};

export const posy = line({ name: "Posy", element: "bloom", colour: WOOL }, baby, () => sat(0.5, 1), ewe);
