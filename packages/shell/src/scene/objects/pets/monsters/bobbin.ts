// Bobbin, silk: a silk moth. The newborn is a caterpillar; it winds itself into a cocoon like thread on a bobbin,
// with only its face showing; and the grown one comes out a moth, all ruff and feathered feelers, on wings of its own.
import type { Form } from "../form.ts";
import { ball, limb, paint, paintPair, pair, part, ring } from "../sdf.ts";
import type { Paint, Part } from "../sdf.ts";
import { cheeks, line, none, shortArms, stubFeet } from "./kit.ts";
import { band, both, above, below, tube } from "./shapes.ts";

const CORAL = "#FF8F7A";
const BLUSH = "#FFC2B0";
const DEEP = "#E8604F";
const SILK = "#FFF6E6";
const SPUN = "#F6D9B0";

/** A feeler on each side: plain for the caterpillar, feathered for the moth. */
const feelers = (y: number, long: number, feathered: boolean): Part[] => [
  pair(tube([[0.1, y, 0.06], [0.17, y + long * 0.6, 0.04], [0.26, y + long, 0.02]], [0.03, 0.022]), DEEP, 0.03),
  ...(feathered ? [0.35, 0.6, 0.85].map((t) => pair(ball([0.1 + 0.16 * t + 0.035, y + long * t - 0.02, 0.03], [0.07 - t * 0.03, 0.022, 0.03], [0, 0, -0.5]), DEEP, 0.015)) : []),
];

const baby = (): Form => ({
  // A caterpillar reared up: its head, and three rounds of it behind on the floor.
  parts: [part(ball([0, 0.2, -0.06], 0.2), CORAL), part(ball([0, 0.42, 0.05], [0.28, 0.265, 0.26]), CORAL, 0.07), part(ball([0, 0.15, -0.3], 0.155), BLUSH, 0.03), part(ball([0, 0.11, -0.48], 0.115), CORAL, 0.03), ...feelers(0.64, 0.12, false)],
  gait: "scurry",
  arms: shortArms([0.19, 0.27, 0.1], CORAL, DEEP),
  feet: stubFeet(0.1, DEEP),
  paints: [paint(ball([0, 0.2, 0.13], [0.11, 0.11, 0.1]), SILK, 0.04), cheeks(0.2, 0.36, 0.2, 0.048)],
  eyes: { x: 0.125, y: 0.44, r: 0.05 },
  mouth: 0.345,
  wing: { at: [0.18, 0.3, -0.12] },
  top: 0.8,
});

/** Thread wound round and round, a little askew each time. */
const wound = (...at: number[]): Paint[] => at.map((y, i) => paint(both(band(y, 0.017, 0.035, 1), both(above(0.06), below(0.86))), SPUN, 0.007 + i * 0));

const middle = (): Form => ({
  // A cocoon: no arms and no feet, a face at the gap, and the end of the thread on top.
  parts: [part(ball([0, 0.44, 0], [0.275, 0.44, 0.265]), SILK), part(tube([[0, 0.84, 0], [0.03, 0.95, 0], [0.1, 0.98, 0]], [0.04, 0.02]), SILK, 0.03), part(ball([0, 0.52, 0.17], [0.2, 0.15, 0.11]), CORAL, 0.02)],
  gait: "hop",
  arms: none([0.26, 0.45, 0]),
  feet: none([0.12, 0.1, 0]),
  paints: [...wound(0.16, 0.3, 0.72), cheeks(0.14, 0.47, 0.25, 0.04)],
  eyes: { x: 0.1, y: 0.54, r: 0.045 },
  mouth: 0.45,
  wing: { at: [0.2, 0.5, -0.12] },
  top: 1.0,
});

const grown = (crowned: boolean): Form => ({
  parts: [
    part(ball([0, 0.3, -0.03], [0.27, 0.3, 0.28]), CORAL),
    part(ball([0, 0.68, 0.04], [0.3, 0.27, 0.27]), CORAL, 0.06),
    // The ruff of a moth: a deep collar of silk.
    part(ring([0, 0.47, 0.01], 0.2, 0.1), SILK, 0.07),
    ...feelers(0.9, crowned ? 0.34 : 0.28, true),
  ],
  gait: "scurry",
  arms: shortArms([0.2, 0.42, 0.2], CORAL, SILK),
  feet: stubFeet(0.14, DEEP),
  paints: [paint(band(0.2, 0.035, 0.012, 2), BLUSH, 0.01), ...(crowned ? [paint(band(0.09, 0.03, 0.012, 2), BLUSH, 0.01)] : []), cheeks(0.21, 0.61, 0.22, 0.05)],
  eyes: { x: 0.13, y: 0.71, r: 0.048 },
  mouth: 0.6,
  wing: { at: [0.2, 0.5, -0.14], color: SILK, tip: CORAL, size: crowned ? 1.3 : 1.2 },
  top: crowned ? 1.28 : 1.22,
});

export const bobbin = line({ name: "Bobbin", element: "silk", colour: CORAL }, baby, middle, grown);
