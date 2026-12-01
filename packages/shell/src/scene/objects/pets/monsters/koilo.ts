// Koilo, brook: a little gold fish that swims in the air, and wants to be a dragon. The newborn is a fry, all
// eyes; the middle one a koi with whiskers and a fan of a tail; the grown one has reared up into a river dragon.
import { PLAIN } from "../form.ts";
import type { Box, Form, Limb } from "../form.ts";
import { ball, limb, paint, pair, part } from "../sdf.ts";
import type { Part, V3 } from "../sdf.ts";
import { BODY, cheeks, line, none } from "./kit.ts";
import { tube } from "./shapes.ts";

const GOLD = "#FFAE2B";
const FIN = "#FF6B6B";
const BELLY = "#FFF3DC";
const TAIL: Box = [[-0.45, -0.45, -0.6], [0.45, 0.5, 0.3]];
const swims = (hover: number): Form["tune"] => ({ ...PLAIN, hover, sway: 1.4, bounce: 0.8 });

/** A fan of a tail in two lobes, which beats from side to side. */
const fan = (pivot: V3, k: number): NonNullable<Form["tail"]> => ({
  pivot,
  parts: [part(limb([0, 0, 0.04], [0, 0, -0.1 * k], 0.085 * k, 0.05 * k), GOLD), part(ball([0, 0.11 * k, -0.2 * k], [0.03, 0.15 * k, 0.12 * k], [0.6, 0, 0]), FIN, 0.03), part(ball([0, -0.11 * k, -0.2 * k], [0.03, 0.15 * k, 0.12 * k], [-0.6, 0, 0]), FIN, 0.03)],
  paints: [],
  speed: 3.4,
  swing: 0.5,
});
/** A fin at each side, held out and a little back. */
const fins = (at: V3, k: number): Limb => ({ pivot: at, tip: [at[0] + 0.14 * k, at[1] - 0.1 * k, at[2] - 0.05], reach: [0.4, 1.4], parts: [part(ball([at[0] + 0.07 * k, at[1] - 0.06 * k, at[2] - 0.03], [0.035, 0.11 * k, 0.08 * k], [0.3, 0, 0.75]), FIN, 0.03)] });
/** Whiskers, each ending in a bead. */
const whiskers = (y: number, z: number, long: number): Part[] => [pair(tube([[0.1, y, z], [0.2, y - long * 0.3, z + 0.04], [0.26, y - long, z + 0.02]], 0.022), FIN, 0.02), pair(ball([0.265, y - long - 0.02, z + 0.02], 0.036), FIN, 0.012)];

const baby = (): Form => ({
  parts: [part(ball([0, 0.34, 0], [0.27, 0.27, 0.3]), GOLD), part(ball([0, 0.61, -0.04], [0.035, 0.07, 0.11], [-0.4, 0, 0]), FIN, 0.03)],
  gait: "glide",
  arms: fins([0.24, 0.3, 0.02], 0.7),
  feet: none([0.1, 0.1, 0]),
  paints: [paint(ball([0, 0.2, 0.1], [0.2, 0.14, 0.24]), BELLY, 0.04), cheeks(0.19, 0.3, 0.22, 0.045)],
  eyes: { x: 0.13, y: 0.4, r: 0.056 },
  mouth: 0.28,
  tail: fan([0, 0.34, -0.28], 0.75),
  wing: { at: [0.18, 0.4, -0.12] },
  tune: swims(0.14),
  boxes: { body: BODY, tail: TAIL },
  top: 0.7,
});

const middle = (): Form => ({
  parts: [part(ball([0, 0.4, -0.08], [0.25, 0.25, 0.4]), GOLD), part(ball([0, 0.46, 0.14], [0.28, 0.27, 0.27]), GOLD, 0.1), part(ball([0, 0.7, -0.12], [0.035, 0.1, 0.2], [-0.25, 0, 0]), FIN, 0.03), ...whiskers(0.38, 0.33, 0.1)],
  gait: "glide",
  arms: fins([0.24, 0.36, 0.0], 1),
  feet: none([0.1, 0.1, 0]),
  paints: [paint(ball([0, 0.24, 0.02], [0.2, 0.14, 0.4]), BELLY, 0.04), paint(ball([0, 0.72, 0.16], [0.11, 0.08, 0.1]), FIN, 0.015), cheeks(0.2, 0.42, 0.33, 0.045)],
  eyes: { x: 0.135, y: 0.52, r: 0.052 },
  mouth: 0.4,
  tail: fan([0, 0.4, -0.45], 1.1),
  wing: { at: [0.18, 0.46, -0.16] },
  tune: swims(0.16),
  boxes: { body: BODY, tail: TAIL },
  top: 0.84,
});

const grown = (crowned: boolean): Form => {
  // Its body rises from a coil behind to a head held high.
  const spine: V3[] = [[0, 0.3, -0.42], [0, 0.16, -0.2], [0, 0.2, 0.04], [0, 0.44, 0.1], [0, 0.7, 0.04], [0, 0.88, 0.08]];
  return {
    parts: [
      part(tube(spine, [0.12, 0.17, 0.2, 0.2, 0.19, 0.2]), GOLD),
      part(ball([0, 0.98, 0.1], [0.28, 0.26, 0.27]), GOLD, 0.08),
      ...whiskers(0.9, 0.3, crowned ? 0.28 : 0.2),
      // A crest down its back, and two small horns.
      ...[[0.86, -0.13], [0.66, -0.16], [0.44, -0.1]].map(([y, z]) => part(ball([0, y!, z!], [0.035, 0.11, 0.09], [-0.3, 0, 0]), FIN, 0.03)),
      pair(limb([0.12, 1.18, 0.04], [0.17, crowned ? 1.36 : 1.32, -0.04], 0.045, 0.014), FIN, 0.03),
    ],
    gait: "glide",
    arms: fins([0.19, 0.62, 0.08], 1.1),
    feet: none([0.1, 0.1, 0]),
    paints: [paint(ball([0, 0.52, 0.26], [0.13, 0.36, 0.12]), BELLY, 0.03), paint(ball([0, 0.12, 0], [0.3, 0.1, 0.3]), BELLY, 0.04), paint(ball([0, 1.22, 0.14], [0.1, 0.07, 0.1]), FIN, 0.015), cheeks(0.2, 0.92, 0.3, 0.045)],
    eyes: { x: 0.13, y: 1.03, r: 0.048 },
    mouth: 0.91,
    tail: fan([0, 0.3, -0.5], crowned ? 1.35 : 1.2),
    wing: { at: [0.17, 0.74, -0.1] },
    tune: swims(0.12),
    boxes: { body: BODY, tail: TAIL },
    top: 1.38,
  };
};

export const koilo = line({ name: "Koilo", element: "brook", colour: GOLD }, baby, middle, grown);
