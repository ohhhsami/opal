// Hush, dusk: a hedgehog that comes out when the light goes. Its spines are the colour of the evening; the
// newborn has a few soft ones, and on the grown one each ends in a point of light, like the first stars.
import type { Form } from "../form.ts";
import { ball, limb, paint, paintPair, pair, part } from "../sdf.ts";
import type { Paint, Part, V3 } from "../sdf.ts";
import { cheeks, fourLegs, line, NOSED, shortArms, stubFeet } from "./kit.ts";

const SHADE = "#A98BFF";
const DEEP = "#7C5CE0";
const FACE = "#FFF0E0";
const GLOW = "#FFF3A6";

/**
 * Its coat: a hood of spines over its back and the top of its head. `c` and `r` are the hood, `long` each spine,
 * `rows` how far down from the top each ring of them sits (degrees), `lit` whether their tips are alight.
 */
function coat(c: V3, r: V3, long: number, rows: readonly number[], lit: boolean): { solid: Part[]; tips: Paint[] } {
  const solid: Part[] = [part(ball(c, r), SHADE, 0.05)];
  const tips: Paint[] = [];
  for (const [i, down] of rows.entries()) {
    const f = (down * Math.PI) / 180;
    // Round the back of it from one side to the other: the middle one alone, the rest in pairs.
    for (const round of i % 2 ? [28, 80] : [0, 55, 105]) {
      const a = (round * Math.PI) / 180;
      const raw: V3 = [Math.sin(f) * Math.sin(a), Math.cos(f), -Math.sin(f) * Math.cos(a) - 0.15];
      const size = Math.hypot(...raw);
      const d: V3 = [raw[0] / size, raw[1] / size, raw[2] / size];
      const from: V3 = [c[0] + d[0] * r[0] * 0.8, c[1] + d[1] * r[1] * 0.8, c[2] + d[2] * r[2] * 0.8];
      const to: V3 = [from[0] + d[0] * long, from[1] + d[1] * long, from[2] + d[2] * long];
      const spine = limb(from, to, 0.072, 0.02);
      solid.push(round ? pair(spine, DEEP, 0.03) : part(spine, DEEP, 0.03));
      if (lit) tips.push(round ? paintPair(ball(to, long * 0.36), GLOW, long * 0.2) : paint(ball(to, long * 0.36), GLOW, long * 0.2));
    }
  }
  return { solid, tips };
}
/** Its face: pale, drawn out to a pointed snout with a dark nose, and small round ears. */
const face = (y: number, z: number, k: number): Part[] => [
  part(limb([0, y - 0.04 * k, z - 0.06], [0, y - 0.075 * k, z + 0.12 * k], 0.12 * k, 0.045 * k), FACE, 0.06),
  part(ball([0, y - 0.07 * k, z + 0.16 * k], 0.034 * k), DEEP, 0.008),
  pair(ball([0.24 * k, y + 0.17 * k, z - 0.2], [0.065 * k, 0.07 * k, 0.045]), FACE, 0.03),
];

const made = (k: number, long: number, rows: readonly number[], lit: boolean): Form => {
  const c = coat([0, 0.44 * k, -0.07], [0.34 * k, 0.4 * k, 0.33 * k], long, rows, lit);
  return {
    parts: [part(ball([0, 0.3 * k, 0.02], [0.3 * k, 0.3 * k, 0.28 * k]), FACE), part(ball([0, 0.56 * k, 0.07], [0.3 * k, 0.25 * k, 0.26 * k]), FACE, 0.1), ...c.solid, ...face(0.56 * k, 0.3, k)],
    gait: "scurry",
    arms: shortArms([0.2 * k, 0.36 * k, 0.21], FACE, DEEP),
    feet: stubFeet(0.14 * k, DEEP),
    paints: [...c.tips, cheeks(0.2 * k, 0.5 * k, 0.27, 0.045)],
    eyes: { x: 0.13 * k, y: 0.6 * k, r: 0.047 },
    mouth: 0.435 * k,
    wing: { at: [0.2 * k, 0.4 * k, -0.2] },
    top: 0.84 * k + long,
  };
};

/** Grown, it goes on four feet under a great fan of quills, every one tipped with light. */
const quilled = (crowned: boolean): Form => {
  const c = coat([0, 0.5, -0.14], [0.3, 0.3, 0.36], crowned ? 0.42 : 0.34, crowned ? [12, 34, 56, 78] : [15, 42, 70], true);
  return {
    ...fourLegs(FACE, DEEP, 0.15, 0.24, 0.13, -0.27, 0.064),
    parts: [part(ball([0, 0.36, -0.1], [0.26, 0.22, 0.34]), FACE), ...c.solid],
    head: { pivot: [0, 0.4, 0.16], parts: [part(ball([0, 0.47, 0.26], [0.23, 0.21, 0.2]), FACE, 0.05), ...face(0.48, 0.42, 0.95)] },
    paints: [...c.tips, cheeks(0.16, 0.42, 0.4, 0.042)],
    eyes: { x: 0.115, y: 0.52, r: 0.045 },
    mouth: 0.365,
    wing: { at: [0.24, 0.5, -0.02] },
    boxes: { body: [[-0.8, -0.06, -1.0], [0.8, 1.6, 0.58]], head: NOSED },
    top: 1.2,
  };
};

export const hush = line({ name: "Hush", element: "dusk", colour: SHADE }, () => made(0.78, 0.07, [30, 65], false), () => made(1, 0.13, [25, 55, 85], false), quilled);
