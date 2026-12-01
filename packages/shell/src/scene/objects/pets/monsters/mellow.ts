// Mellow, marsh: a capybara that sits so still that things grow on it. The newborn has one small leaf of
// clover on its head; the middle one a whole clover and moss down its back; the grown one a patch in flower.
import type { Form } from "../form.ts";
import { ball, box, limb, paint, pair, part } from "../sdf.ts";
import type { Part } from "../sdf.ts";
import { cheeks, dumpling, fourLegs, line } from "./kit.ts";
import { above } from "./shapes.ts";

const BROWN = "#D9955B";
const DARK = "#A9643A";
const MUZZLE = "#F4CFA4";
const MOSS = "#7BCB5A";
const LEAF = "#3FB868";
const BLOOM = "#FFF6F0";

/** A clover: a short stalk and so many round leaves at the top of it. */
const clover = (x: number, y: number, z: number, r: number, leaves: number): Part[] => [
  part(limb([x, y - 0.03, z], [x, y + r * 1.2, z], 0.022, 0.018), LEAF, 0.015),
  ...Array.from({ length: leaves }, (_, i) => {
    const a = (i / leaves) * Math.PI * 2 + 0.5;
    return part(ball([x + Math.sin(a) * r * 0.75, y + r * 1.25, z + Math.cos(a) * r * 0.75], [r * 0.72, r * 0.3, r * 0.72]), LEAF, 0.012);
  }),
];
/** A broad blunt muzzle with a dark nose across the top of it, and small ears set far back. */
const face = (y: number, z: number, k: number): Part[] => [
  part(box([0, y - 0.06 * k, z], [0.15 * k, 0.11 * k, 0.1 * k], 0.085 * k), MUZZLE, 0.05),
  part(ball([0, y + 0.01 * k, z + 0.095 * k], [0.06 * k, 0.03 * k, 0.03 * k]), DARK, 0.008),
  pair(ball([0.19 * k, y + 0.2 * k, z - 0.25 * k], [0.06 * k, 0.065 * k, 0.045 * k]), DARK, 0.03),
];

const baby = (): Form => {
  const d = dumpling(BROWN, DARK);
  return {
    parts: [...d.parts, ...face(0.42, 0.26, 0.72), ...clover(0, 0.72, 0.02, 0.07, 1)],
    gait: "scurry",
    arms: d.arms,
    feet: d.feet,
    paints: [d.cheek],
    eyes: { ...d.eyes, y: 0.5, x: 0.15 },
    wing: d.wing,
    top: 0.86,
  };
};

const soaker = (k: number, grown: Part[], top: number): Form => {
  const head = 0.54 * k;
  return {
    ...fourLegs(BROWN, DARK, 0.17 * k, 0.24 * k, 0.16 * k, -0.25 * k, 0.07 * k),
    parts: [part(box([0, 0.37 * k, -0.07], [0.27 * k, 0.21 * k, 0.34 * k], 0.19 * k), BROWN)],
    head: { pivot: [0, 0.42 * k, 0.16], parts: [part(box([0, head, 0.26], [0.24 * k, 0.21 * k, 0.21 * k], 0.17 * k), BROWN, 0.05), ...face(head - 0.01 * k, 0.4, k), ...grown] },
    // Moss down its back: everything above its shoulders, along the middle of it.
    paints: [paint((x, y, z) => Math.max(ball([0, 0.6 * k, -0.1], [0.17 * k, 0.12 * k, 0.3 * k])(x, y, z), above(0.5 * k)(x, y, z), z - 0.02), MOSS, 0.02), cheeks(0.2 * k, head - 0.08 * k, 0.4, 0.045)],
    eyes: { x: 0.15 * k, y: head + 0.07 * k, r: 0.043 },
    wing: { at: [0.2 * k, 0.48 * k, -0.1] },
    top,
  };
};

const middle = (): Form => soaker(1, clover(0, 0.76, 0.24, 0.09, 3), 0.92);
const grown = (crowned: boolean): Form => {
  const h = 0.54 * 1.14 + 0.2 * 1.14;
  return soaker(1.14, [...clover(0, h + 0.02, 0.24, 0.1, 3), ...clover(-0.12, h - 0.02, 0.2, 0.075, 3), ...clover(0.12, h - 0.02, 0.2, 0.075, 3), ...(crowned ? [part(ball([0.02, h + 0.2, 0.25], 0.06), BLOOM, 0.012)] : [])], h + (crowned ? 0.28 : 0.2));
};

export const mellow = line({ name: "Mellow", element: "marsh", colour: BROWN }, baby, middle, grown);
