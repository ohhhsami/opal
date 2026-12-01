// Orbie, mind: a snail, and you should not look too long at its shell. The newborn has hardly a turn to it; the
// shell winds on as it grows, and the grown one's has wound up into a spire.
import type { Form } from "../form.ts";
import { ball, limb, paint, pair, part } from "../sdf.ts";
import type { Paint, Part, V3 } from "../sdf.ts";
import { cheeks, line, none } from "./kit.ts";
import { spiral, tube } from "./shapes.ts";

const PINK = "#FF9EBB";
const DEEP = "#F06C9B";
const SHELL = "#8FE8FF";
const WHORL = "#2FA8E0";
const BEAD = "#FFD43B";

/** Its body: a foot along the floor, a head low at the front of it, and two feelers with beads on. */
const snail = (head: number, long: number, r: number, feel: number): Part[] => [
  part(ball([0, 0.075, -0.08], [0.21, 0.075, 0.24 + long]), DEEP),
  part(limb([0, 0.15, -0.2 - long], [0, 0.19, 0.12], 0.09, 0.16), PINK, 0.06),
  part(ball([0, head, 0.19], [r, r * 0.92, r * 0.92]), PINK, 0.08),
  pair(tube([[0.09, head + r * 0.7, 0.18], [0.15, head + r * 0.7 + feel * 0.6, 0.17], [0.19, head + r * 0.7 + feel, 0.17]], 0.028), DEEP, 0.03),
  pair(ball([0.195, head + r * 0.7 + feel + 0.035, 0.17], 0.05), BEAD, 0.015),
];
/** Its shell: round, a little flat at the sides, with a whorl wound on each side of it and a lip where it opens. */
function shell(c: V3, r: number, turns: number): { solid: Part[]; whorl: Paint } {
  // The whorl is drawn side on, so it is the same line all the way through from one side to the other.
  const wound = tube(spiral([0, c[1], c[2]], r * 0.78, r * 0.08, -0.6, turns, Math.round(turns * 16) + 2, [0, 0, 1], [0, 1, 0]), 0.024);
  return {
    solid: [part(ball(c, [r * 0.8, r, r]), SHELL, 0.02), part(ball([0, c[1] - r * 0.55, c[2] + r * 0.72], [r * 0.62, r * 0.3, r * 0.3]), SHELL, 0.03)],
    whorl: paint((x, y, z) => Math.max(wound(0, y, z), r * 0.45 - Math.abs(x)), WHORL, 0.008),
  };
}

/** A shell grown tall: whorl on whorl, each smaller, leaning back to a point. */
function spire(whorls: number): { solid: Part[]; whorl: Paint } {
  const solid: Part[] = [];
  const seams: ReturnType<typeof ball>[] = [];
  let y = 0.4;
  for (let i = 0; i < whorls; i++) {
    const t = i / (whorls - 1);
    const r = 0.28 - 0.2 * t;
    // Each sits well down into the one below it.
    if (i) y += (r + 0.28 - 0.2 * ((i - 1) / (whorls - 1))) * 0.72 * 0.74;
    const c: V3 = [0, y, -0.3 - 0.16 * t];
    solid.push(part(ball(c, [r * 0.9, r * 0.72, r]), SHELL, 0.015));
    // The seam under each whorl, where it sits on the one below.
    if (i) seams.push(ball([0, c[1] - r * 0.6, c[2] + 0.02], [r * 1.5, 0.018, r * 1.5], [-0.2, 0, 0]));
  }
  solid.push(part(ball([0, 0.22, -0.1], [0.18, 0.1, 0.1]), SHELL, 0.03));
  return { solid, whorl: paint((x, y, z) => Math.min(...seams.map((s) => s(x, y, z))), WHORL, 0.008) };
}

const made = (head: number, long: number, r: number, size: number, turns: number, tall = 0): Form => {
  const s = tall ? spire(tall) : shell([0, 0.17 + size * 0.86, -0.1 - size * 0.5 - long], size, turns);
  return {
    parts: [...snail(head, long, r, 0.12 + size * 0.5), ...s.solid],
    gait: "glide",
    arms: none([0.2, 0.3, 0.1]),
    feet: none([0.1, 0.08, 0]),
    paints: [s.whorl, cheeks(r * 0.72, head - r * 0.22, 0.19 + r * 0.6, 0.048)],
    eyes: { x: r * 0.46, y: head + r * 0.08, r: 0.048 },
    mouth: head - r * 0.36,
    wing: { at: [0.16, 0.26, -0.04] },
    top: tall ? 1.24 : Math.max(head + r * 0.7 + 0.12 + size * 0.5 + 0.09, 0.17 + size * 1.86),
  };
};

export const orbie = line({ name: "Orbie", element: "mind", colour: PINK }, () => made(0.36, 0, 0.25, 0.14, 1.2), () => made(0.37, 0.03, 0.25, 0.23, 1.9), (crowned) => made(0.38, 0.08, 0.26, 0.3, 2.5, crowned ? 5 : 4));
