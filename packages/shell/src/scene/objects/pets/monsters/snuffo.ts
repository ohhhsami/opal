// Snuffo, dune: an aardvark of the sand. All nose and ears. The newborn has the ears already and a button of a
// nose; the nose grows out as it does, and the grown one carries the ripples of the dunes down its back.
import type { Form } from "../form.ts";
import { ball, limb, paint, paintPair, pair, part } from "../sdf.ts";
import type { Paint, Part } from "../sdf.ts";
import { BODY, dumpling, fourLegs, line, NOSED, spot } from "./kit.ts";
import { tube } from "./shapes.ts";

const SAND = "#F1C28B";
const EARTH = "#E07B4A";
const PALE = "#FFF3D6";
const INNER = "#FFB199";

/** Long ears that stand and lean out, pink inside. */
const ears = (x: number, y: number, z: number, long: number): { solid: Part; inner: Paint } => ({
  solid: pair(ball([x + long * 0.2, y + long * 0.8, z], [0.075, long, 0.045], [0, 0, -0.28]), SAND, 0.04),
  inner: paintPair(ball([x + long * 0.2, y + long * 0.82, z + 0.04], [0.036, long * 0.7, 0.03], [0, 0, -0.28]), INNER, 0.012),
});
/** The snout: out from the face and down, with a dark tip. */
const snout = (y: number, z: number, long: number, thick: number): Part[] => [part(tube([[0, y, z], [0, y - long * 0.2, z + long * 0.6], [0, y - long * 0.55, z + long]], [thick, thick * 0.85, thick * 0.66]), SAND, 0.05), part(ball([0, y - long * 0.57, z + long + thick * 0.4], thick * 0.5), EARTH, 0.01)];
/** A few grains of sand on each cheek. */
const grains = (x: number, y: number, z: number): Paint[] => [paintPair(spot(x, y, z, 0.02), EARTH, 0.008), paintPair(spot(x + 0.05, y + 0.035, z, 0.017), EARTH, 0.008)];
/** Ripples: lines across its back, as wind leaves on sand. */
const ripples = (y: number, k: number, ...at: number[]): Paint[] => at.map((z) => paint(tube([[-0.24 * k, y - 0.08, z + 0.03], [-0.1 * k, y + 0.06, z - 0.02], [0.1 * k, y + 0.06, z + 0.03], [0.24 * k, y - 0.08, z - 0.02]], 0.02), EARTH, 0.008));

const baby = (): Form => {
  const d = dumpling(SAND, EARTH);
  const e = ears(0.13, 0.66, 0.01, 0.15);
  return {
    parts: [...d.parts, e.solid, ...snout(0.41, 0.27, 0.07, 0.085)],
    gait: "scurry",
    arms: d.arms,
    feet: d.feet,
    paints: [paint(ball([0, 0.2, 0.17], [0.13, 0.13, 0.1]), PALE, 0.03), e.inner, ...grains(0.2, 0.39, 0.2)],
    eyes: { ...d.eyes, y: 0.5 },
    wing: d.wing,
    top: 0.98,
  };
};

const walker = (k: number, nose: number, lines: number[]): Form => {
  const head = 0.52 * k;
  const e = ears(0.1 * k, head + 0.14 * k, 0.2, 0.2 * k + 0.04);
  return {
    ...fourLegs(SAND, EARTH, 0.15 * k, 0.26 * k, 0.15 * k, -0.24 * k, 0.062 * k),
    parts: [part(ball([0, 0.38 * k, -0.07], [0.25 * k, 0.21 * k, 0.33 * k]), SAND)],
    head: { pivot: [0, 0.42 * k, 0.16], parts: [part(ball([0, head, 0.24], [0.23 * k, 0.21 * k, 0.2 * k]), SAND, 0.05), e.solid, ...snout(head - 0.03 * k, 0.38, nose, 0.095 * k)] },
    paints: [paint(ball([0, 0.2 * k, -0.07], [0.3, 0.1 * k, 0.4]), PALE, 0.04), e.inner, ...ripples(0.56 * k, k, ...lines), ...grains(0.15 * k, head - 0.08 * k, 0.36)],
    eyes: { x: 0.115 * k, y: head + 0.05 * k, r: 0.045 },
    tail: { pivot: [0, 0.36 * k, -0.37 * k], parts: [part(limb([0, 0, 0.04], [0, -0.16 * k, -0.2 * k], 0.085 * k, 0.03), SAND)], paints: [paint(ball([0, -0.17 * k, -0.21 * k], 0.07), EARTH, 0.03)], speed: 7, swing: 0.3 },
    wing: { at: [0.19 * k, 0.48 * k, -0.1] },
    boxes: { body: BODY, head: NOSED, tail: [[-0.3, -0.42, -0.5], [0.3, 0.3, 0.3]] },
    top: head + 0.56 * k + 0.08,
  };
};

export const snuffo = line({ name: "Snuffo", element: "dune", colour: SAND }, baby, () => walker(1, 0.14, [-0.08]), (crowned) => walker(1.14, 0.2, crowned ? [0.02, -0.12, -0.26] : [-0.02, -0.2]));
