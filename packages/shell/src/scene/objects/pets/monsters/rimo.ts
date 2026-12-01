// Rimo, frost: a musk-ox calf. Snow settles on it and never melts, and what drips from the snow freezes on the
// way down. The newborn has a dollop and two drops; the grown one a blanket of snow hung all round with icicles.
import type { Form } from "../form.ts";
import { ball, limb, paint, paintPair, pair, part } from "../sdf.ts";
import type { Paint, Part, V3 } from "../sdf.ts";
import { BODY, cheeks, dumpling, fourLegs, line, NOSED } from "./kit.ts";
import { tube } from "./shapes.ts";

const ICE = "#9DBBFF";
// Snow with the least blue in it, so it stands off a white room and off pearl wings.
const SNOW = "#EAF4FF";
const GLASS = "#C4ECFF";
const TIP = "#7FE0FF";
const DEEP = "#6688E8";

/** An icicle on each side, hanging from `from`, `long`, leaning out a little. Its point is bluer. */
const icicle = (from: V3, long: number, thick = 0.05): { solid: Part; tip: Paint } => {
  const to: V3 = [from[0] + long * 0.3, from[1] - long, from[2]];
  return { solid: pair(limb(from, to, thick, 0.014), GLASS, 0.02), tip: paintPair(ball(to, long * 0.3), TIP, long * 0.2) };
};

/** Horns of ice: out from its brow and up to a point. And an ear under each. */
const horns = (y: number, z: number, k: number): Part[] => [
  pair(tube([[0.17 * k, y, z], [0.31 * k, y + 0.02 * k, z], [0.4 * k, y + 0.13 * k, z + 0.01], [0.38 * k, y + 0.27 * k, z + 0.03]], [0.06, 0.056, 0.045, 0.016]), GLASS, 0.03),
  pair(ball([0.31 * k, y - 0.13 * k, z - 0.02], [0.1 * k, 0.05 * k, 0.06 * k], [0, 0, -0.5]), ICE, 0.035),
];
/** A broad pale muzzle with two nostrils. */
const snout = (y: number, z: number, k: number): Part[] => [part(ball([0, y, z], [0.14 * k, 0.095 * k, 0.09 * k]), SNOW, 0.045), pair(ball([0.045 * k, y + 0.025 * k, z + 0.075 * k], 0.02), DEEP, 0.004)];

const baby = (): Form => {
  const d = dumpling(ICE, SNOW);
  const drop = icicle([0.25, 0.65, 0.02], 0.15, 0.045);
  return {
    parts: [...d.parts, part(ball([0, 0.67, 0.02], [0.27, 0.1, 0.25]), SNOW, 0.03), part(ball([0.04, 0.74, 0.02], [0.13, 0.07, 0.12]), SNOW, 0.05), drop.solid, ...snout(0.41, 0.27, 0.8), pair(limb([0.2, 0.7, 0.05], [0.27, 0.8, 0.05], 0.05, 0.02), GLASS, 0.03)],
    gait: "scurry",
    arms: d.arms,
    feet: d.feet,
    paints: [paint(ball([0, 0.2, 0.17], [0.13, 0.13, 0.1]), SNOW, 0.04), drop.tip, d.cheek],
    eyes: { ...d.eyes, y: 0.5 },
    mouth: 0.345,
    wing: d.wing,
    top: 0.81,
  };
};

/** Up on four feet under its snow. `k` is how big it is, `long` how far the icicles have grown, `at` where along its sides they hang. */
const ox = (k: number, long: number, at: readonly (readonly [number, number])[], hump: number): Form => {
  // Each hangs from the edge of the snow where it is: nearer the middle toward the ends of its back.
  const ice = at.map(([z, part]) => icicle([0.25 * k * Math.sqrt(Math.max(0.1, 1 - ((z * k + 0.07) / (0.33 * k)) ** 2)), 0.53 * k, z * k], long * part));
  const head = 0.58 * k;
  return {
    ...fourLegs(ICE, SNOW, 0.16 * k, 0.25 * k, 0.17 * k, -0.25 * k, 0.074 * k),
    parts: [
      part(ball([0, 0.38 * k, -0.05], [0.28 * k, 0.24 * k, 0.35 * k]), ICE),
      part(ball([0, 0.55 * k, -0.07], [0.275 * k, 0.12 * k, 0.33 * k]), SNOW, 0.03),
      ...(hump > 0 ? [part(ball([0.03, 0.64 * k + hump * 0.3, -0.1], [0.19 * k, 0.08 + hump, 0.22 * k]), SNOW, 0.08)] : []),
      ...ice.map((i) => i.solid),
    ],
    head: {
      pivot: [0, 0.44 * k, 0.2],
      parts: [part(ball([0, head, 0.27], [0.27 * k, 0.235 * k, 0.225 * k]), ICE, 0.05), part(ball([0, head + 0.17 * k, 0.25], [0.26 * k, 0.085 * k, 0.22 * k]), SNOW, 0.03), ...horns(head + 0.1 * k, 0.24, k), ...snout(head - 0.08 * k, 0.45, k)],
    },
    paints: [...ice.map((i) => i.tip), paintPair(ball([0.38 * k, head + 0.38 * k, 0.27], 0.1), TIP, 0.07), cheeks(0.2 * k, head - 0.03 * k, 0.4, 0.045)],
    eyes: { x: 0.125 * k, y: head + 0.05 * k, r: 0.046 },
    mouth: head - 0.15 * k,
    tail: { pivot: [0, 0.42 * k, -0.38 * k], parts: [part(ball([0, 0.01, -0.03], 0.085 * k), SNOW)], paints: [], speed: 10, swing: 0.3 },
    wing: { at: [0.2 * k, 0.46 * k, -0.1] },
    top: 0.84 * k + hump * 1.3,
  };
};

const FEW = [[0.1, 0.8], [-0.07, 1], [-0.24, 0.75]] as const;

/** Grown, it is all shoulder: a great hump under the snow, its head carried low, a beard of ice. */
const bison = (crowned: boolean): Form => {
  const long = crowned ? 0.4 : 0.34;
  const ice = ([[0.16, 0.75], [0.02, 1], [-0.12, 0.8]] as const).map(([z, part]) => icicle([0.3, 0.72, z], long * part));
  return {
    ...fourLegs(ICE, SNOW, 0.19, 0.3, 0.2, -0.3, 0.082),
    parts: [
      part(ball([0, 0.42, -0.16], [0.27, 0.24, 0.36]), ICE),
      part(ball([0, 0.6, 0.06], [0.34, 0.33, 0.3]), ICE, 0.1),
      part(ball([0, 0.86, 0.04], [0.31, 0.14, 0.27]), SNOW, 0.04),
      part(ball([0.04, 0.97 + (crowned ? 0.04 : 0), 0.02], [0.2, crowned ? 0.14 : 0.1, 0.18]), SNOW, 0.08),
      part(ball([0, 0.6, -0.3], [0.24, 0.09, 0.22]), SNOW, 0.04),
      ...ice.map((i) => i.solid),
    ],
    head: { pivot: [0, 0.5, 0.3], parts: [part(ball([0, 0.5, 0.36], [0.25, 0.22, 0.2]), ICE, 0.05), ...horns(0.6, 0.33, 1.1), ...snout(0.42, 0.52, 1), part(limb([0, 0.33, 0.45], [0, 0.13, 0.48], 0.06, 0.014), GLASS, 0.02)] },
    paints: [...ice.map((i) => i.tip), paintPair(ball([0.42, 0.9, 0.36], 0.1), TIP, 0.07), paint(ball([0, 0.13, 0.48], 0.09), TIP, 0.06), cheeks(0.19, 0.48, 0.48, 0.045)],
    eyes: { x: 0.125, y: 0.56, r: 0.045 },
    mouth: 0.36,
    tail: { pivot: [0, 0.5, -0.5], parts: [part(ball([0, 0.01, -0.03], 0.1), SNOW)], paints: [], speed: 10, swing: 0.3 },
    wing: { at: [0.24, 0.62, -0.12] },
    boxes: { body: BODY, head: NOSED },
    top: 1.12,
  };
};

export const rimo = line({ name: "Rimo", element: "frost", colour: ICE }, baby, () => ox(1, 0.22, FEW, 0), bison);
