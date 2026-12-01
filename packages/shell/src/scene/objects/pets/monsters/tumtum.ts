// Tumtum, echo: a frog with a voice bigger than it is. The newborn is a froglet that still has its tail and
// only a bubble of a throat; the throat swells as it grows, and the grown one's is a drum it carries under its chin.
import type { Form } from "../form.ts";
import { ball, limb, paint, paintPair, pair, part } from "../sdf.ts";
import type { Paint, Part } from "../sdf.ts";
import { cheeks, line, longFeet, shortArms, stubFeet } from "./kit.ts";

const RED = "#EE3F5F";
const DARK = "#C42348";
const SKIN = "#FFF2DA";
const TOE = "#FFC93C";

/** A frog's head: wide and flat, with an eye raised on a dome at each side of the top. */
const frog = (y: number, k: number): Part[] => [part(ball([0, y, 0.05], [0.34 * k, 0.21 * k, 0.28 * k]), RED, 0.1), pair(ball([0.17 * k, y + 0.17 * k, 0.1], 0.115 * k), RED, 0.04)];
/** Its throat: a pale bag under its chin, which it fills to sing. */
const throat = (y: number, r: number): Part => part(ball([0, y, 0.19], [r * 1.15, r, r * 0.85]), SKIN, 0.03);
/** Spots down its back. */
const spots = (y: number, k: number): Paint[] => [paint(ball([0, y, -0.25], [0.07 * k, 0.07 * k, 0.14]), DARK, 0.012), paintPair(ball([0.15 * k, y - 0.13 * k, -0.2], [0.05 * k, 0.05 * k, 0.14]), DARK, 0.012), paintPair(ball([0.11 * k, y + 0.16 * k, -0.2], [0.04 * k, 0.04 * k, 0.14]), DARK, 0.012)];

const baby = (): Form => ({
  parts: [part(ball([0, 0.2, 0], [0.22, 0.2, 0.2]), RED), ...frog(0.42, 0.88), throat(0.27, 0.08)],
  gait: "hop",
  arms: shortArms([0.2, 0.25, 0.1], RED, TOE),
  feet: stubFeet(0.13, TOE),
  paints: [paint(ball([0, 0.16, 0.16], [0.14, 0.1, 0.1]), SKIN, 0.03), cheeks(0.23, 0.38, 0.2, 0.045)],
  eyes: { x: 0.15, y: 0.585, r: 0.05 },
  mouth: 0.4,
  // Still a tadpole behind.
  tail: { pivot: [0, 0.16, -0.17], parts: [part(limb([0, 0, 0.03], [0, 0.02, -0.2], 0.085, 0.03), RED), part(ball([0, 0.03, -0.2], [0.025, 0.09, 0.1]), DARK, 0.03)], paints: [], speed: 8, swing: 0.5 },
  wing: { at: [0.18, 0.3, -0.12] },
  top: 0.7,
});

const sung = (k: number, sac: number, crowned: boolean): Form => ({
  parts: [part(ball([0, 0.27 * k, -0.03], [0.28 * k, 0.26 * k, 0.27 * k]), RED), ...frog(0.57 * k, k), throat(0.4 * k - sac * 0.2, sac)],
  gait: "hop",
  arms: shortArms([0.21 * k, 0.33 * k, 0.16], RED, TOE),
  feet: longFeet(0.18 * k, RED, TOE),
  paints: [paint(ball([0, 0.2 * k, 0.2], [0.16 * k, 0.13 * k, 0.1]), SKIN, 0.03), ...spots(0.5 * k, k), ...(crowned ? [paintPair(ball([0.24 * k, 0.24 * k, -0.1], [0.14, 0.05, 0.05]), DARK, 0.012)] : []), cheeks(0.26 * k, 0.52 * k, 0.2, 0.05)],
  eyes: { x: 0.17 * k, y: 0.755 * k, r: 0.05 },
  mouth: 0.54 * k,
  wing: { at: [0.2 * k, 0.4 * k, -0.14] },
  top: 0.87 * k,
});

/** Grown, it is a bullfrog: squat, far wider than it is tall, and most of the front of it is throat. */
const bull = (crowned: boolean): Form => {
  const sac = crowned ? 0.27 : 0.23;
  return {
    parts: [
      part(ball([0, 0.27, -0.08], [0.42, 0.27, 0.36]), RED),
      part(ball([0, 0.5, 0.05], [0.44, 0.22, 0.3]), RED, 0.1),
      pair(ball([0.24, 0.69, 0.1], 0.135), RED, 0.04),
      part(ball([0, 0.3, 0.24], [sac * 1.2, sac, sac * 0.85]), SKIN, 0.03),
    ],
    gait: "hop",
    arms: shortArms([0.3, 0.3, 0.2], RED, TOE),
    feet: longFeet(0.32, RED, TOE),
    paints: [...spots(0.5, 1.5), paintPair(ball([0.36, 0.26, -0.12], [0.14, 0.05, 0.05]), DARK, 0.012), cheeks(0.36, 0.46, 0.2, 0.055)],
    eyes: { x: 0.24, y: 0.725, r: 0.054 },
    mouth: 0.5,
    wing: { at: [0.28, 0.42, -0.2] },
    top: 0.86,
  };
};

export const tumtum = line({ name: "Tumtum", element: "echo", colour: RED }, baby, () => sung(1, 0.12, false), bull);
