// Furlo, leaf: a squirrel whose tail is a fern that has not finished unrolling. The newborn carries the whole
// frond rolled up tight behind it; growing unrolls it, and the grown one walks under a full frond that still
// keeps a last curl at its tip.
import { CREAM } from "../form.ts";
import type { Box, Form } from "../form.ts";
import { ball, box, limb, paint, paintPair, pair, part } from "../sdf.ts";
import type { Paint, Part, V3 } from "../sdf.ts";
import { BODY, dumpling, hangingArms, line, longFeet, muzzle, walkingFeet } from "./kit.ts";
import { spiral, tube } from "./shapes.ts";

const GREEN = "#7FD957";
const DEEP = "#2FA35A";
const YOUNG = "#E3F56B";
const FROND: Box = [[-0.5, -0.2, -0.55], [0.5, 1.4, 0.42]];

/** A rolled frond, face on. */
const roll = (c: V3, r: number, thick: number, turns: number): Part => part(tube(spiral(c, r, r * 0.18, -Math.PI / 2, turns, Math.round(14 * turns) + 2), [thick, thick * 0.8]), YOUNG, 0.03);

/**
 * Its tail: a stalk up its back that arches over its head, leaflets in pairs along the top of it, and what is
 * still rolled at the tip. `high` is how far the stalk has grown, `over` how far it reaches forward, `leaves` how
 * long each pair is from the lowest up, `curl` how much is still rolled.
 */
function frond(pivot: V3, high: number, over: number, leaves: readonly number[], curl: number): NonNullable<Form["tail"]> {
  const back = -0.14 - high * 0.1;
  const at = (t: number): V3 => [0, high * t, back * Math.sin(Math.PI * Math.min(1, t * 1.15)) + over * t * t * t];
  const stalk = [0, 0.2, 0.4, 0.6, 0.8, 1].map(at);
  stalk[0] = [0, 0, 0.02];
  const parts: Part[] = [part(tube(stalk, [0.07, 0.062, 0.052, 0.042]), DEEP)];
  leaves.forEach((long, i) => {
    const p = at(0.62 + (0.36 * i) / Math.max(1, leaves.length - 1 || 1));
    parts.push(pair(ball([0.03 + long * 0.74, p[1] + long * 0.32, p[2]], [long, 0.036, 0.052], [0, 0, 0.45]), DEEP, 0.02));
  });
  const tip = at(1);
  parts.push(roll([0, tip[1] + curl * 1.2, tip[2]], curl, curl * 0.47, curl > 0.08 ? 1.3 : 1.1));
  return { pivot, parts, paints: [], speed: 2.2, swing: 0.16 };
}

/** A squirrel's two front teeth, under its nose. */
const teeth = (y: number, z: number): Part => part(box([0, y, z], [0.03, 0.026, 0.014], 0.012), "#FFFFFF", 0.006);
/** Ears like two small leaves, paler inside. */
const ears = (y: number, k: number): { solid: Part; inner: Paint } => ({
  solid: pair(ball([0.2, y, 0], [0.075 * k, 0.13 * k, 0.045], [0, 0, -0.42]), DEEP, 0.04),
  inner: paintPair(ball([0.2, y + 0.01, 0.04], [0.036 * k, 0.085 * k, 0.03], [0, 0, -0.42]), YOUNG, 0.014),
});

const baby = (): Form => {
  const d = dumpling(GREEN);
  return {
    parts: [...d.parts, pair(ball([0.17, 0.71, 0.01], [0.055, 0.075, 0.04], [0, 0, -0.4]), DEEP, 0.04)],
    gait: "hop",
    arms: d.arms,
    feet: d.feet,
    paints: [paint(ball([0, 0.2, 0.17], [0.12, 0.12, 0.1]), CREAM, 0.04)],
    eyes: d.eyes,
    mouth: d.mouth,
    tail: frond([0, 0.16, -0.17], 0.56, 0.06, [], 0.115),
    wing: d.wing,
    boxes: { body: BODY, tail: FROND },
    top: 1.0,
  };
};

const middle = (): Form => {
  const e = ears(0.9, 1);
  return {
    parts: [part(ball([0, 0.27, -0.02], [0.24, 0.27, 0.23]), GREEN), part(ball([0, 0.63, 0.04], [0.32, 0.28, 0.28]), GREEN, 0.06), e.solid, ...muzzle(0.565, 0.295, CREAM, DEEP), teeth(0.53, 0.335)],
    gait: "hop",
    arms: { pivot: [0.18, 0.37, 0.11], tip: [0.1, 0.32, 0.25], reach: [1.25, 1.15], parts: [part(limb([0.18, 0.36, 0.12], [0.1, 0.32, 0.23], 0.06, 0.055), GREEN)] },
    feet: longFeet(0.15, GREEN, CREAM),
    paints: [paint(ball([0, 0.27, 0.2], [0.13, 0.17, 0.1]), CREAM, 0.04), e.inner],
    eyes: { x: 0.14, y: 0.66, r: 0.047 },
    mouth: 0.545,
    tail: frond([0, 0.18, -0.2], 0.86, 0.1, [0.1, 0.085], 0.1),
    wing: { at: [0.16, 0.42, -0.14] },
    boxes: { body: BODY, tail: FROND },
    top: 1.3,
  };
};

const grown = (crowned: boolean): Form => {
  const e = ears(1.04, 1.25);
  return {
    parts: [part(ball([0, 0.36, -0.02], [0.25, 0.34, 0.24]), GREEN), part(ball([0, 0.79, 0.04], [0.3, 0.265, 0.265]), GREEN, 0.07), e.solid, ...muzzle(0.725, 0.285, CREAM, DEEP), teeth(0.69, 0.325)],
    gait: "stride",
    arms: hangingArms([0.22, 0.52, 0.04], GREEN, CREAM),
    feet: walkingFeet(0.13, GREEN, CREAM),
    paints: [paint(ball([0, 0.36, 0.21], [0.14, 0.22, 0.1]), CREAM, 0.04), e.inner],
    eyes: { x: 0.135, y: 0.82, r: 0.044 },
    mouth: 0.705,
    tail: frond([0, 0.22, -0.2], crowned ? 1.04 : 1.0, 0.2, crowned ? [0.13, 0.17, 0.16, 0.12, 0.085] : [0.13, 0.16, 0.125, 0.085], 0.06),
    wing: { at: [0.18, 0.54, -0.15] },
    boxes: { body: BODY, tail: FROND },
    top: 1.36,
  };
};

export const furlo = line({ name: "Furlo", element: "leaf", colour: GREEN }, baby, middle, grown);
