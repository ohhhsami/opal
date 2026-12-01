// Embry, ember: a red panda whose tail is a row of banked coals. The newborn has one ring that glows; each ring
// it grows glows too, the tufts of its ears catch, and the grown one walks upright with its whole tail alight.
import type { Box, Form } from "../form.ts";
import { ball, limb, paint, paintPair, pair, part } from "../sdf.ts";
import type { Paint, Part, V3 } from "../sdf.ts";
import { BODY, dumpling, hangingArms, line, sitting, spot, walkingFeet } from "./kit.ts";
import { tube } from "./shapes.ts";

const RUST = "#F2643D";
const SOOT = "#7E2A3C";
const MASK = "#FFF0D9";
const GLOW = "#FFC933";
const HOT = "#FFF6BF";
const BRUSH: Box = [[-0.3, -0.25, -0.55], [0.62, 0.95, 0.3]];

/** A lick of flame from `at`, `high`, leaning `lean` to the side. */
const lick = (at: V3, high: number, wide: number, lean: number): ReturnType<typeof tube> =>
  tube([at, [at[0] + lean * 0.7, at[1] + high * 0.4, at[2]], [at[0] + lean * 0.3, at[1] + high * 0.72, at[2]], [at[0] + lean, at[1] + high, at[2]]], [wide, wide * 0.9, wide * 0.5, 0.012]);

/** Its face: pale cheeks, a pale dot over each eye, a pale muzzle with a dark nose. */
const face = (y: number, z: number, k = 1): { solid: Part[]; paints: Paint[] } => ({
  solid: [part(ball([0, y - 0.075 * k, z], [0.12 * k, 0.082 * k, 0.085 * k]), MASK, 0.045), part(ball([0, y - 0.045 * k, z + 0.085 * k], [0.034 * k, 0.025 * k, 0.022 * k]), SOOT, 0.006)],
  paints: [paintPair(ball([0.215 * k, y - 0.09 * k, z - 0.09], [0.1 * k, 0.085 * k, 0.12]), MASK, 0.02), paintPair(spot(0.135 * k, y + 0.085 * k, z - 0.05, 0.03 * k), MASK, 0.012)],
});

/** Round-cornered ears, pale inside, with a tuft that has caught. `fire` is how high the tuft burns. */
const ears = (y: number, k: number, fire: number): { solid: Part[]; paints: Paint[] } => {
  const tip: V3 = [0.2 + 0.125 * k, y + 0.2 * k, 0];
  return {
    solid: [pair(limb([0.2, y, 0.01], tip, 0.12 * k, 0.045 * k), RUST, 0.045), ...(fire > 0 ? [pair(lick([tip[0] - 0.01, tip[1] - 0.01, 0], fire, 0.05, 0.03), GLOW, 0.03)] : [])],
    paints: [paintPair(ball([0.2 + 0.07 * k, y + 0.1 * k, 0.07], [0.05 * k, 0.085 * k, 0.045], [0, 0, -0.5]), MASK, 0.012), ...(fire > 0 ? [paintPair(ball([tip[0], tip[1] + fire * 0.75, 0], fire * 0.5), HOT, fire * 0.4)] : [])],
  };
};

/**
 * Its tail: thick, out to its right and up, ringed with coals. `long` is how much of it there is, `rings` how
 * many glow, `alight` how high a flame stands on each ring.
 */
function brush(pivot: V3, long: number, rings: number, alight: number): NonNullable<Form["tail"]> {
  const path: V3[] = [[0, 0, 0.02], [0.15 * long, 0.06 * long, -0.15 * long], [0.26 * long, 0.3 * long, -0.2 * long], [0.25 * long, 0.58 * long, -0.17 * long], [0.16 * long, 0.78 * long, -0.11 * long]];
  const girth = [0.075, 0.115, 0.125, 0.11, 0.07];
  const parts: Part[] = [part(tube(path, girth), RUST)];
  const paints: Paint[] = [paint(ball(path[4]!, 0.085), SOOT, 0.03)];
  for (let i = 0; i < rings; i++) {
    // Each ring lies across the tail where it is, about half way along and on up.
    const t = 0.36 + (0.5 * i) / Math.max(1, rings - 1 || 1);
    const k = Math.min(3, Math.floor(t * 4));
    const f = t * 4 - k;
    const [a, b] = [path[k]!, path[k + 1]!];
    const c: V3 = [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f];
    const lean = Math.atan2(b[0] - a[0], b[1] - a[1]);
    paints.push(paint(ball(c, [0.2, 0.026, 0.2], [0, 0, -lean]), GLOW, 0.01));
    if (alight > 0) parts.push(part(lick([c[0] + 0.1, c[1], c[2]], alight, 0.045, 0.06), GLOW, 0.03));
  }
  return { pivot, parts, paints, speed: 1.9, swing: 0.16 };
}

const baby = (): Form => {
  const d = dumpling(RUST, SOOT);
  const f = face(0.47, 0.285, 0.72);
  return {
    parts: [...d.parts, pair(limb([0.19, 0.66, 0.01], [0.27, 0.78, 0], 0.085, 0.04), RUST, 0.045), ...f.solid],
    gait: "scurry",
    arms: { ...d.arms, parts: [part(limb([0.2, 0.27, 0.11], [0.145, 0.21, 0.21], 0.05, 0.04), SOOT)] },
    feet: d.feet,
    paints: [...f.paints, paintPair(ball([0.245, 0.74, 0.05], [0.035, 0.05, 0.04], [0, 0, -0.5]), MASK, 0.012)],
    eyes: d.eyes,
    wing: d.wing,
    tail: brush([0, 0.14, -0.17], 0.42, 1, 0),
    boxes: { body: BODY, tail: BRUSH },
    top: 0.82,
  };
};

const middle = (): Form => {
  const { body, ...legs } = sitting(RUST, SOOT, SOOT);
  const f = face(0.675, 0.3);
  const e = ears(0.82, 1, 0.1);
  return {
    ...legs,
    parts: body,
    head: { pivot: [0, 0.45, 0], parts: [part(ball([0, 0.65, 0.04], [0.34, 0.28, 0.29]), RUST, 0.06), ...e.solid, ...f.solid] },
    paints: [paint(ball([0, 0.27, 0.2], [0.13, 0.19, 0.1]), SOOT, 0.03), ...e.paints, ...f.paints],
    eyes: { x: 0.15, y: 0.685, r: 0.046 },
    tail: brush([0, 0.14, -0.18], 0.62, 2, 0),
    wing: { at: [0.16, 0.42, -0.14] },
    boxes: { body: BODY, tail: BRUSH },
    top: 1.14,
  };
};

const grown = (crowned: boolean): Form => {
  const f = face(0.835, 0.295);
  const e = ears(0.97, 1.05, crowned ? 0.17 : 0.13);
  return {
    parts: [
      part(ball([0, 0.37, -0.02], [0.26, 0.35, 0.24]), RUST),
      part(ball([0, 0.81, 0.04], [0.32, 0.27, 0.275]), RUST, 0.07),
      ...e.solid,
      ...f.solid,
      // The ruff of its cheeks, drawn out to a point.
      pair(limb([0.25, 0.75, 0.1], [0.37, 0.72, 0.06], 0.08, 0.03), MASK, 0.05),
    ],
    gait: "stride",
    arms: hangingArms([0.23, 0.54, 0.04], SOOT, SOOT),
    feet: walkingFeet(0.13, SOOT, SOOT),
    paints: [paint(ball([0, 0.35, 0.21], [0.15, 0.24, 0.1]), SOOT, 0.03), ...e.paints, ...f.paints],
    eyes: { x: 0.145, y: 0.845, r: 0.044 },
    tail: brush([0, 0.22, -0.2], crowned ? 1.02 : 0.95, crowned ? 4 : 3, crowned ? 0.15 : 0.1),
    wing: { at: [0.19, 0.56, -0.15] },
    boxes: { body: BODY, tail: BRUSH },
    top: 1.34,
  };
};

export const embry = line({ name: "Embry", element: "ember", colour: RUST }, baby, middle, grown);
