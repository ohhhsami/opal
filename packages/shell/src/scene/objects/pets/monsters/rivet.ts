// Rivet, plate: a pink armadillo. The newborn is rolled up tight with only its face out; the middle one
// has unrolled onto four feet under three bands of plate; the grown one wears a helm and a knob on its tail.
import type { Form } from "../form.ts";
import { ball, limb, paint, pair, part, ring } from "../sdf.ts";
import type { Paint, Part } from "../sdf.ts";
import { BODY, cheeks, dumpling, fourLegs, hangingArms, line, NOSED, walkingFeet } from "./kit.ts";
import { both, above } from "./shapes.ts";

const PLATE = "#FF9DB5";
const SEAM = "#F2688F";
const FUR = "#FFF3E2";
const UPRIGHT = [Math.PI / 2, 0, 0] as const;

/** Its face: pale, with a snout drawn out to a pink nose, and ears that stand. */
const face = (y: number, z: number, k: number): Part[] => [
  part(limb([0, y - 0.05 * k, z], [0, y - 0.09 * k, z + 0.15 * k], 0.11 * k, 0.05 * k), FUR, 0.05),
  part(ball([0, y - 0.085 * k, z + 0.2 * k], 0.03 * k), SEAM, 0.006),
  pair(limb([0.14 * k, y + 0.16 * k, z - 0.16 * k], [0.21 * k, y + 0.34 * k, z - 0.18 * k], 0.07 * k, 0.03), PLATE, 0.04),
];

const baby = (): Form => {
  const d = dumpling(PLATE, SEAM);
  return {
    // Rolled up: a ball of plate, banded, and the face at the gap.
    parts: [...d.parts, part(ring([0, 0.4, 0.0], 0.3, 0.04, UPRIGHT), SEAM, 0.03), pair(limb([0.14, 0.68, 0.02], [0.18, 0.8, 0], 0.055, 0.03), PLATE, 0.04)],
    gait: "scurry",
    arms: d.arms,
    feet: d.feet,
    paints: [paint(ball([0, 0.4, 0.26], [0.2, 0.17, 0.12]), FUR, 0.012), cheeks(0.15, 0.37, 0.24, 0.04)],
    eyes: { x: 0.11, y: 0.45, r: 0.048 },
    mouth: 0.35,
    wing: d.wing,
    top: 0.84,
  };
};

/** Unrolled onto four feet: a dome of plate in bands, a pale face, a tail of plate. `bands` is where the seams run. */
const plated = (k: number, bands: readonly number[], helm: boolean, knob: number): Form => {
  const head = 0.5 * k;
  const shell = (z: number): number => 0.3 * k * Math.sqrt(Math.max(0.05, 1 - ((z + 0.07) / (0.36 * k)) ** 2));
  return {
    ...fourLegs(FUR, SEAM, 0.15 * k, 0.22 * k, 0.15 * k, -0.25 * k, 0.062 * k),
    parts: [part(ball([0, 0.34 * k, -0.07], [0.285 * k, 0.28 * k, 0.36 * k]), PLATE), ...bands.map((z) => part(ring([0, 0.33 * k, z * k], shell(z * k), 0.03, UPRIGHT), SEAM, 0.03))],
    head: { pivot: [0, 0.4 * k, 0.2], parts: [part(ball([0, head, 0.3], [0.21 * k, 0.2 * k, 0.19 * k]), FUR, 0.05), ...face(head, 0.36, k), ...(helm ? [part(both(ball([0, head + 0.05 * k, 0.28], [0.225 * k, 0.2 * k, 0.2 * k]), above(head + 0.06 * k)), PLATE, 0.012)] : [])] },
    paints: [paint(ball([0, 0.1 * k, -0.07], [0.3, 0.14 * k, 0.4]), FUR, 0.03), cheeks(0.15 * k, head - 0.07 * k, 0.42, 0.042)],
    eyes: { x: 0.105 * k, y: head + 0.03 * k, r: 0.045 },
    mouth: head - 0.165 * k,
    tail: { pivot: [0, 0.3 * k, -0.4 * k], parts: [part(limb([0, 0, 0.04], [0, -0.1 * k, -0.2 * k], 0.075 * k, 0.035), PLATE), ...(knob ? [part(ball([0, -0.11 * k, -0.22 * k], knob), SEAM, 0.015)] : [])], paints: [], speed: 8, swing: 0.3 },
    wing: { at: [0.2 * k, 0.48 * k, -0.1] },
    boxes: { body: BODY, head: NOSED, tail: [[-0.3, -0.42, -0.5], [0.3, 0.3, 0.3]] },
    top: head + 0.4 * k,
  };
};

/** Grown, it stands up: pale in front, its plate down its back like a cloak, sat back on a tail with a knob to it. */
const upright = (crowned: boolean): Form => ({
  parts: [
    part(ball([0, 0.4, 0.02], [0.26, 0.38, 0.24]), FUR),
    part(ball([0, 0.46, -0.1], [0.31, 0.43, 0.27]), PLATE, 0.03),
    ...(crowned ? [0.74, 0.56, 0.38, 0.2] : [0.7, 0.48, 0.26]).map((y) => part(ring([0, y, -0.12], 0.3 * Math.sqrt(Math.max(0.1, 1 - ((y - 0.46) / 0.43) ** 2)), 0.028), SEAM, 0.03)),
    part(ball([0, 0.9, 0.06], [0.22, 0.2, 0.2]), FUR, 0.05),
    ...face(0.9, 0.12, 1.05),
    part(both(ball([0, 0.95, 0.04], [0.235, 0.2, 0.21]), above(0.96)), PLATE, 0.012),
  ],
  gait: "stride",
  arms: hangingArms([0.25, 0.6, 0.08], FUR, SEAM, 0.2),
  feet: walkingFeet(0.14, FUR, SEAM),
  paints: [cheeks(0.15, 0.83, 0.22, 0.042)],
  eyes: { x: 0.11, y: 0.93, r: 0.045 },
  mouth: 0.725,
  tail: { pivot: [0, 0.2, -0.3], parts: [part(limb([0, 0, 0.04], [0, -0.13, -0.26], 0.09, 0.04), PLATE), part(ball([0, -0.14, -0.29], crowned ? 0.08 : 0.065), SEAM, 0.015)], paints: [], speed: 6, swing: 0.25 },
  wing: { at: [0.22, 0.62, -0.2] },
  boxes: { body: BODY, tail: [[-0.3, -0.42, -0.5], [0.3, 0.3, 0.3]] },
  top: 1.3,
});

export const rivet = line({ name: "Rivet", element: "plate", colour: PLATE }, baby, () => plated(1, [0.08, -0.07, -0.22], false, 0), upright);
