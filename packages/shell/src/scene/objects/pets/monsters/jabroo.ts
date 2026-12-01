// Jabroo, grit: a joey that boxes. Its forepaws are red and far too big for it. The newborn only has the paws;
// the middle one has the legs and the tail to stand its ground; the grown one has a pouch, and means it.
import { WHITE } from "../form.ts";
import type { Box, Form, Limb } from "../form.ts";
import { ball, limb, paint, paintPair, pair, part } from "../sdf.ts";
import type { Paint, Part, V3 } from "../sdf.ts";
import { BODY, cheeks, dumpling, line, longFeet, muzzle, TALL } from "./kit.ts";
import { band, both, above, below } from "./shapes.ts";

const BLUE = "#4A90F2";
const DEEP = "#2F6FD6";
const GLOVE = "#F03E4F";
const PROP: Box = [[-0.3, -0.42, -0.72], [0.3, 0.3, 0.3]];

/** An arm held up in front, with a great round red paw on the end of it. */
const mitts = (at: V3, r: number): Limb => {
  const tip: V3 = [at[0] - 0.06, at[1] - 0.03, at[2] + 0.15];
  return { pivot: at, tip, reach: [1.2, 1.1], parts: [part(limb(at, [tip[0] + 0.01, tip[1], tip[2] - 0.04], 0.055, 0.05), BLUE), part(ball(tip, [r, r * 0.9, r * 1.05]), GLOVE, 0.03)] };
};
/** Tall ears, paler inside. */
const ears = (y: number, long: number): { solid: Part; inner: Paint } => ({
  solid: pair(limb([0.16, y, 0], [0.24, y + long, -0.03], 0.085, 0.04), BLUE, 0.04),
  inner: paintPair(ball([0.2, y + long * 0.55, 0.045], [0.03, long * 0.36, 0.035], [0, 0, -0.3]), WHITE, 0.012),
});
/** A kangaroo's tail: thick, straight back and down to the floor, to lean on. */
const prop = (y: number, k: number): NonNullable<Form["tail"]> => ({ pivot: [0, y, -0.2], parts: [part(limb([0, 0, 0.03], [0, -y + 0.06, -0.34 * k], 0.11 * k, 0.045), BLUE)], paints: [], speed: 1.5, swing: 0.1 });

const baby = (): Form => {
  const d = dumpling(BLUE, DEEP);
  return {
    parts: [...d.parts, pair(limb([0.15, 0.68, 0.01], [0.2, 0.84, -0.01], 0.065, 0.035), BLUE, 0.04)],
    gait: "hop",
    arms: mitts([0.2, 0.27, 0.11], 0.07),
    feet: d.feet,
    paints: [paint(ball([0, 0.2, 0.17], [0.13, 0.13, 0.1]), WHITE, 0.03), d.cheek],
    eyes: d.eyes,
    mouth: d.mouth,
    wing: d.wing,
    top: 0.88,
  };
};

const middle = (): Form => {
  const e = ears(0.86, 0.24);
  return {
    parts: [part(ball([0, 0.28, -0.03], [0.25, 0.28, 0.24]), BLUE), part(ball([0, 0.64, 0.04], [0.31, 0.27, 0.275]), BLUE, 0.06), e.solid, ...muzzle(0.58, 0.29, WHITE, DEEP)],
    gait: "hop",
    arms: mitts([0.19, 0.4, 0.12], 0.09),
    feet: longFeet(0.16, BLUE, DEEP),
    paints: [paint(ball([0, 0.26, 0.2], [0.14, 0.17, 0.1]), WHITE, 0.02), e.inner, cheeks(0.23, 0.57, 0.21)],
    eyes: { x: 0.14, y: 0.68, r: 0.046 },
    mouth: 0.555,
    tail: prop(0.2, 0.8),
    wing: { at: [0.17, 0.42, -0.14] },
    boxes: { body: BODY, tail: PROP },
    top: 1.12,
  };
};

/** Grown, it is a kangaroo: tall and small-headed over great haunches, with a long face and a tail to sit back on. */
const grown = (crowned: boolean): Form => {
  const e = ears(1.26, 0.3);
  return {
    parts: [
      part(ball([0, 0.33, -0.08], [0.3, 0.32, 0.3]), BLUE),
      part(ball([0, 0.72, 0.02], [0.21, 0.26, 0.2]), BLUE, 0.1),
      part(limb([0, 0.9, 0.04], [0, 1.04, 0.09], 0.13, 0.12), BLUE, 0.06),
      part(ball([0, 1.12, 0.1], [0.22, 0.2, 0.21]), BLUE, 0.06),
      e.solid,
      // A long face.
      part(limb([0, 1.07, 0.22], [0, 1.03, 0.37], 0.115, 0.075), WHITE, 0.04),
      part(ball([0, 1.05, 0.44], [0.04, 0.03, 0.028]), DEEP, 0.006),
    ],
    gait: "hop",
    arms: mitts([0.2, 0.74, 0.13], crowned ? 0.115 : 0.105),
    feet: { pivot: [0.2, 0.18, 0], tip: [0.2, 0.05, 0.36], parts: [part(ball([0.2, 0.15, 0], [0.1, 0.13, 0.13]), BLUE), part(ball([0.2, 0.05, 0.17], [0.09, 0.052, 0.2]), GLOVE, 0.04)] },
    paints: [
      paint(ball([0, 0.5, 0.2], [0.14, 0.4, 0.12]), WHITE, 0.02),
      // The mouth of its pouch: a line across its belly, and deeper once it is crowned.
      paint(both(ball([0, crowned ? 0.4 : 0.37, 0.21], [0.15, 0.06, 0.12]), both(above(crowned ? 0.38 : 0.36), below(crowned ? 0.43 : 0.395))), DEEP, 0.008),
      e.inner,
      cheeks(0.17, 1.06, 0.26, 0.045),
    ],
    eyes: { x: 0.115, y: 1.16, r: 0.043 },
    mouth: 0.985,
    tail: prop(0.26, 1.2),
    wing: { at: [0.2, 0.62, -0.16] },
    boxes: { body: TALL, tail: PROP },
    top: 1.6,
  };
};

export const jabroo = line({ name: "Jabroo", element: "grit", colour: BLUE }, baby, middle, grown);
