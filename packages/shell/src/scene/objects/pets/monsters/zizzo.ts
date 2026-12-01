// Zizzo, spark: a bumblebee with a spark looking for somewhere to jump. The grub has one feeler and nothing to
// jump to; the middle one grows a second; on the grown one the spark crosses between them, and stays.
import { CREAM } from "../form.ts";
import type { Form } from "../form.ts";
import { ball, limb, paint, pair, part, ring } from "../sdf.ts";
import type { Part } from "../sdf.ts";
import { both, above, below, jagged, tube, zigzag } from "./shapes.ts";
import { dumpling, line, shortArms, stubFeet, TALL } from "./kit.ts";

const VIOLET = "#8E5BF2";
const DUSK = "#6B3FD4";
const BOLT = "#FFE23D";
const GLOW = "#FFF7A8";

/** The jumper it wears: one jagged band round the body between two heights. */
const jumper = (y: number, high: number, half: number) => paint(both(jagged(y, high, 9, half), both(above(y - high - half - 0.02), below(y + high + half + 0.02))), CREAM, 0.008);

/** A pole with a charged bobble on the end, on each side. */
const poles = (foot: readonly [number, number, number], top: readonly [number, number, number], r: number): Part[] => [
  pair(tube([foot, [(foot[0] + top[0]) / 2 + 0.02, (foot[1] + top[1]) / 2, (foot[2] + top[2]) / 2], top], [0.034, 0.028]), DUSK, 0.03),
  pair(ball([top[0] + 0.01, top[1] + r * 0.6, top[2]], r), BOLT, 0.02),
];

const bobTail = (r: number): NonNullable<Form["tail"]> => ({
  pivot: [0, 0.2, -0.34],
  parts: [part(limb([0, 0, 0.04], [0, 0.13, -0.09], 0.04, 0.03), DUSK), part(ball([0, 0.17, -0.12], r), BOLT, 0.02)],
  paints: [],
  speed: 12,
  swing: 0.45,
});

const baby = (): Form => {
  const d = dumpling(VIOLET, BOLT);
  return {
    parts: [...d.parts, part(tube([[0, 0.7, 0.02], [0, 0.84, 0.01]], 0.034), DUSK, 0.03), part(ball([0, 0.9, 0.01], 0.082), BOLT, 0.02)],
    gait: "scurry",
    arms: d.arms,
    feet: d.feet,
    paints: [jumper(0.19, 0.035, 0.03), paint(ball([-0.03, 0.94, 0.05], 0.035), GLOW, 0.03)],
    eyes: { ...d.eyes, x: 0.15 },
    mouth: d.mouth,
    wing: d.wing,
    top: 0.98,
  };
};

/** The fuzz round a bumblebee's neck. */
const ruff = (y: number, z: number): Part => part(ring([0, y, z], 0.2, 0.085, [0.45, 0, 0]), BOLT, 0.06);

const middle = (): Form => ({
  parts: [part(ball([0, 0.27, -0.05], [0.31, 0.26, 0.33]), VIOLET), part(ball([0, 0.52, 0.1], [0.32, 0.265, 0.275]), VIOLET, 0.14), ruff(0.38, 0.03), ...poles([0.1, 0.74, 0.08], [0.2, 0.98, 0.05], 0.078)],
  gait: "scurry",
  arms: shortArms([0.21, 0.35, 0.25], VIOLET, BOLT),
  feet: stubFeet(0.16, BOLT),
  paints: [jumper(0.24, 0.045, 0.034), paint(ball([0, 0.33, 0.34], [0.14, 0.12, 0.12]), CREAM, 0.03)],
  eyes: { x: 0.15, y: 0.56, r: 0.046 },
  mouth: 0.445,
  tail: bobTail(0.07),
  wing: { at: [0.22, 0.4, -0.16] },
  top: 1.1,
});

/** A hoop round its tail-end, which is carried tipped back. */
const hoop = (z: number) => paint((x, y, zz) => Math.max(Math.abs(zz - z + (y - 0.36) * 0.5) - 0.036, zz + 0.1), CREAM, 0.008);

const grown = (crowned: boolean): Form => {
  // The spark itself, crossing from one bobble to the other. Crowned, the first feeler is back in the middle and it crosses twice.
  const spark = crowned
    ? [part(tube(zigzag([0.29, 1.31, 0.03], [0, 1.44, 0.03], 2, 0.05), 0.03), BOLT, 0.015), part(tube(zigzag([0, 1.44, 0.03], [-0.29, 1.31, 0.03], 2, -0.05), 0.03), BOLT, 0.015), part(tube([[0, 0.96, 0.06], [0, 1.34, 0.04]], [0.036, 0.028]), DUSK, 0.03), part(ball([0, 1.44, 0.03], 0.075), BOLT, 0.02)]
    : [part(tube(zigzag([0.29, 1.31, 0.03], [-0.29, 1.31, 0.03], 4, 0.065), 0.03), BOLT, 0.015)];
  return {
    // Grown, it has a waist: a head, a small chest, and a great hooped tail-end carried behind it.
    parts: [
      part(ball([0, 0.38, 0.02], [0.2, 0.22, 0.2]), VIOLET),
      part(ball([0, 0.72, 0.1], [0.3, 0.26, 0.27]), VIOLET, 0.08),
      part(ball([0, 0.36, -0.33], [0.27, 0.27, 0.32], [0.5, 0, 0]), VIOLET, 0.05),
      part(limb([0, 0.27, -0.56], [0, 0.22, -0.65], 0.08, 0.025), BOLT, 0.03),
      ruff(0.55, 0.04),
      ...poles([0.11, 0.94, 0.08], [0.28, 1.25, 0.03], 0.082),
      ...spark,
    ],
    gait: "scurry",
    arms: shortArms([0.2, 0.5, 0.24], VIOLET, BOLT),
    feet: stubFeet(0.13, BOLT, 0.24),
    paints: [hoop(-0.26), hoop(-0.42), paint(ball([0, 0.4, 0.2], [0.12, 0.13, 0.1]), CREAM, 0.03)],
    eyes: { x: 0.15, y: 0.76, r: 0.046 },
    mouth: 0.645,
    wing: { at: [0.19, 0.5, -0.1], color: GLOW, tip: "#FFFFFF" },
    boxes: { body: TALL },
    top: crowned ? 1.52 : 1.42,
  };
};

export const zizzo = line({ name: "Zizzo", element: "spark", colour: VIOLET }, baby, middle, grown);
