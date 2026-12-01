// Drakel, drake: a dragon that takes its time. The newborn is all head, with two nubs for horns; the middle one
// sits like a pup and has grown a snout and a tail with a spade on it; the grown one stands up, pot-bellied, on
// wings of its own.
import type { Box, Form } from "../form.ts";
import { ball, limb, paint, pair, part } from "../sdf.ts";
import type { Paint, Part, V3 } from "../sdf.ts";
import { BODY, cheeks, dumpling, hangingArms, line, sitting, walkingFeet } from "./kit.ts";
import { band, both, tube } from "./shapes.ts";

const ROSE = "#E8558F";
const DEEP = "#BF3A78";
const BELLY = "#FFE3B8";
const PLATE = "#F5C58C";
const HORN = "#FFC93C";
const BEHIND: Box = [[-0.4, -0.25, -0.55], [0.62, 0.8, 0.3]];

/** Horns swept back, and a snout with two nostrils' worth of nose. */
const horns = (y: number, long: number): Part => pair(tube([[0.15, y, 0.02], [0.2, y + long * 0.6, -0.03], [0.21, y + long, -0.1]], [0.06, 0.045, 0.014]), HORN, 0.03);
const snout = (y: number, z: number, k: number): Part[] => [part(ball([0, y, z], [0.15 * k, 0.105 * k, 0.12 * k]), ROSE, 0.05), pair(ball([0.05 * k, y + 0.045 * k, z + 0.1 * k], 0.02), DEEP, 0.004)];
/** The plates of its belly: pale, with a line across between each. */
const plates = (y: number, z: number, wide: number, high: number): Paint[] => {
  const belly = ball([0, y, z], [wide, high, 0.1]);
  return [paint(belly, BELLY, 0.02), ...[-0.4, 0.05, 0.5].map((t) => paint(both(band(y + high * t, 0.012), belly), PLATE, 0.006))];
};
/** A thick tail out to its right, with a spade on the end. */
function spade(pivot: V3, k: number, spines: number): NonNullable<Form["tail"]> {
  const path: V3[] = [[0, 0, 0.02], [0.16 * k, -0.02, -0.14 * k], [0.32 * k, 0.04 * k, -0.2 * k], [0.4 * k, 0.24 * k, -0.18 * k]];
  const parts: Part[] = [part(tube(path, [0.1, 0.085, 0.065, 0.04]), ROSE), part(ball([0.42 * k, 0.33 * k, -0.17 * k], [0.085 * k, 0.1 * k, 0.04], [0, 0, -0.25]), HORN, 0.02)];
  for (let i = 0; i < spines; i++) parts.push(part(ball([(0.13 + 0.1 * i) * k, 0.07 + 0.012 * i, (-0.12 - 0.04 * i) * k], [0.035, 0.05, 0.035]), HORN, 0.015));
  return { pivot, parts, paints: [], speed: 1.8, swing: 0.2 };
}

const baby = (): Form => {
  const d = dumpling(ROSE);
  return {
    parts: [...d.parts, pair(ball([0.13, 0.71, 0.02], [0.045, 0.06, 0.045]), HORN, 0.02)],
    gait: "scurry",
    arms: d.arms,
    feet: d.feet,
    paints: [paint(ball([0, 0.2, 0.17], [0.13, 0.13, 0.1]), BELLY, 0.03), d.cheek],
    eyes: d.eyes,
    mouth: d.mouth,
    tail: spade([0, 0.12, -0.16], 0.55, 0),
    wing: d.wing,
    boxes: { body: BODY, tail: BEHIND },
    top: 0.78,
  };
};

const middle = (): Form => {
  const { body, ...legs } = sitting(ROSE, BELLY);
  return {
    ...legs,
    parts: [...body, part(ball([0, 0.46, -0.2], [0.04, 0.06, 0.05]), HORN, 0.015), part(ball([0, 0.34, -0.24], [0.04, 0.06, 0.05]), HORN, 0.015)],
    head: { pivot: [0, 0.45, 0], parts: [part(ball([0, 0.66, 0.03], [0.32, 0.275, 0.28]), ROSE, 0.06), ...snout(0.6, 0.27, 1), horns(0.88, 0.2)] },
    paints: [...plates(0.3, 0.2, 0.12, 0.18), cheeks(0.235, 0.6, 0.2, 0.05)],
    eyes: { x: 0.15, y: 0.72, r: 0.046 },
    mouth: 0.535,
    tail: spade([0, 0.13, -0.19], 0.85, 1),
    wing: { at: [0.16, 0.42, -0.14] },
    boxes: { body: BODY, tail: BEHIND },
    top: 1.1,
  };
};

const grown = (crowned: boolean): Form => ({
  parts: [
    part(ball([0, 0.4, -0.02], [0.3, 0.38, 0.28]), ROSE),
    part(ball([0, 0.88, 0.04], [0.29, 0.255, 0.265]), ROSE, 0.08),
    ...snout(0.82, 0.27, 1.05),
    horns(1.08, crowned ? 0.3 : 0.24),
    ...[0.72, 0.56, 0.4].map((y, i) => part(ball([0, y, -0.25 - 0.03 * i], [0.04, 0.065, 0.055]), HORN, 0.015)),
  ],
  gait: "stride",
  arms: hangingArms([0.25, 0.6, 0.05], ROSE, BELLY, 0.2),
  feet: walkingFeet(0.15, ROSE, BELLY),
  paints: [...plates(0.38, 0.23, 0.17, 0.27), cheeks(0.22, 0.82, 0.2, 0.05)],
  eyes: { x: 0.14, y: 0.93, r: 0.044 },
  mouth: 0.755,
  tail: spade([0, 0.2, -0.22], 1.1, crowned ? 3 : 2),
  wing: { at: [0.2, 0.62, -0.17], color: DEEP, tip: HORN, size: crowned ? 1.25 : 1.1 },
  boxes: { body: BODY, tail: BEHIND },
  top: 1.4,
});

export const drakel = line({ name: "Drakel", element: "drake", colour: ROSE }, baby, middle, grown);
