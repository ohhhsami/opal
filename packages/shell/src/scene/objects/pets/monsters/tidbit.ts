// Tidbit, tide: a seal pup that is a walking reef. Coral grows on its head: two buds on the newborn, a fork on the middle one,
// a full branching pair on the grown one. It swims the air with a whale's flukes for a tail.
import { CREAM } from "../form.ts";
import type { Form } from "../form.ts";
import { ball, limb, paint, paintPair, pair, part } from "../sdf.ts";
import type { Paint, Part, V3 } from "../sdf.ts";
import { cheeks, dumpling, line, muzzle, sideArms, spot, TALL, webFeet } from "./kit.ts";
import { any, tube } from "./shapes.ts";

const SEA = "#1FC8B4";
const DEEP = "#0E9E97";
const CORAL = "#FF7F86";
const BUD = "#FFD6CF";

/** A branch of coral through the points, thick at the root, with a round pale bud on its end. */
const twigs = (...paths: V3[][]): { solid: Part; buds: Paint[] } => ({
  solid: pair(any(...paths.map((p) => tube(p, [0.046, 0.037]))), CORAL, 0.03),
  buds: paths.map((p) => paintPair(ball(p[p.length - 1]!, 0.05), BUD, 0.03)),
});

const flukes = (k: number): NonNullable<Form["tail"]> => ({
  pivot: [0, 0.2, -0.24],
  parts: [part(limb([0, 0, 0.02], [0, 0.03 * k, -0.15 * k], 0.085, 0.045), SEA), pair(ball([0.1 * k, 0.045 * k, -0.2 * k], [0.125 * k, 0.034, 0.07 * k], [0, 0.55, 0.12]), DEEP, 0.04)],
  paints: [],
  speed: 2.4,
  swing: 0.32,
});

/** Three pale spots down its back. */
const back = (y: number, z: number): Paint[] => [paint(spot(0, y, z, 0.05), BUD, 0.012), paintPair(spot(0.13, y - 0.1, z, 0.038), BUD, 0.012)];

const baby = (): Form => {
  const d = dumpling(SEA, CORAL);
  return {
    parts: [...d.parts, pair(ball([0.115, 0.725, 0.02], [0.05, 0.06, 0.05]), CORAL, 0.02), ...muzzle(0.4, 0.275, CREAM, DEEP, 0.9)],
    gait: "waddle",
    arms: sideArms([0.25, 0.32, 0], DEEP, 0.11, 0.08, 0.042),
    feet: webFeet(0.11, CORAL, 0.07),
    paints: [paint(ball([0, 0.2, 0.17], [0.13, 0.13, 0.1]), CREAM, 0.04), paintPair(ball([0.115, 0.77, 0.02], 0.04), BUD, 0.03), d.cheek, ...back(0.5, -0.24)],
    eyes: { ...d.eyes, y: 0.5 },
    mouth: 0.375,
    tail: flukes(0.75),
    wing: d.wing,
    top: 0.79,
  };
};

const middle = (): Form => {
  const coral = twigs([[0.1, 0.9, 0], [0.15, 1.02, 0], [0.17, 1.13, 0]], [[0.15, 1.02, 0], [0.265, 1.085, 0]]);
  return {
    parts: [part(ball([0, 0.33, 0], [0.3, 0.33, 0.28]), SEA), part(ball([0, 0.68, 0.02], [0.3, 0.27, 0.28]), SEA, 0.13), coral.solid, ...muzzle(0.62, 0.275, CREAM, DEEP, 1.1)],
    gait: "waddle",
    arms: sideArms([0.26, 0.5, 0], DEEP),
    feet: webFeet(0.125, CORAL),
    paints: [paint(ball([0, 0.32, 0.24], [0.2, 0.26, 0.2]), CREAM, 0.014), ...coral.buds, cheeks(0.2, 0.61, 0.21), ...back(0.72, -0.25)],
    eyes: { x: 0.125, y: 0.72, r: 0.044 },
    mouth: 0.585,
    tail: flukes(1),
    wing: { at: [0.25, 0.48, -0.08] },
    top: 1.18,
  };
};

const grown = (crowned: boolean): Form => {
  // Grown, it has a neck: its head is carried high over a long body, and the coral on it is a stag's.
  const coral = twigs(
    [[0.09, 1.2, 0.1], [0.15, 1.32, 0.1], [0.19, 1.44, 0.1], [0.18, 1.56, 0.1]],
    [[0.15, 1.32, 0.1], [0.28, 1.38, 0.1], [0.34, 1.49, 0.1]],
    [[0.19, 1.44, 0.1], [0.275, 1.52, 0.1]],
    ...(crowned ? [[[0.28, 1.38, 0.1], [0.41, 1.39, 0.1]] as V3[], [[0.12, 1.26, 0.1], [0.06, 1.41, 0.1]] as V3[]] : []),
  );
  return {
    parts: [
      part(ball([0, 0.34, -0.05], [0.32, 0.33, 0.33]), SEA),
      part(limb([0, 0.5, 0], [0, 0.92, 0.09], 0.2, 0.15), SEA, 0.08),
      part(ball([0, 1.02, 0.1], [0.25, 0.22, 0.23]), SEA, 0.07),
      coral.solid,
      part(ball([0, 0.6, -0.3], [0.036, crowned ? 0.22 : 0.18, 0.14], [-0.5, 0, 0]), DEEP, 0.04),
      ...muzzle(0.955, 0.325, CREAM, DEEP, 1.05),
    ],
    gait: "waddle",
    arms: sideArms([0.28, 0.5, 0], DEEP, 0.23),
    feet: webFeet(0.14, CORAL, 0.09),
    paints: [paint(ball([0, 0.48, 0.24], [0.17, 0.5, 0.2]), CREAM, 0.014), ...coral.buds, cheeks(0.17, 0.96, 0.27, 0.05), ...back(0.72, -0.3)],
    eyes: { x: 0.115, y: 1.065, r: 0.042 },
    mouth: 0.925,
    tail: flukes(crowned ? 1.2 : 1.1),
    wing: { at: [0.26, 0.5, -0.1] },
    boxes: { body: TALL },
    top: 1.62,
  };
};

export const tidbit = line({ name: "Tidbit", element: "tide", colour: SEA }, baby, middle, grown);
