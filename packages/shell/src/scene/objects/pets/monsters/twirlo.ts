// Twirlo, wind: a hare of the open sky. The wind is always in its ears: they stand a little on the newborn, and
// the longer they grow the further they are blown back, until the grown one's stream out behind it like banners.
import { WHITE } from "../form.ts";
import type { Form } from "../form.ts";
import { ball, limb, paint, paintPair, pair, part } from "../sdf.ts";
import type { Paint, Part, V3 } from "../sdf.ts";
import { BODY, cheeks, dumpling, fourLegs, line, longFeet, muzzle, NOSED } from "./kit.ts";
import { tube } from "./shapes.ts";

const SKY = "#4CCBF2";
const DEEP = "#1FA3DB";
const NOSE = "#FF6FA5";

/** A hare's ears: up from its head, then bent back by the wind. `long` is how long, `blown` how far back. Pink inside. */
const ears = (y: number, long: number, blown: number, z = 0): { solid: Part; inner: Paint } => {
  const path: V3[] = [[0.14, y, z + 0.02], [0.2, y + long * 0.45, z], [0.25 + blown * 0.05, y + long * (0.82 - blown * 0.1), z - long * blown * 0.5], [0.28 + blown * 0.1, y + long * (1 - blown * 0.35), z - long * blown * 1.1]];
  return { solid: pair(tube(path, [0.08, 0.085, 0.07, 0.035]), SKY, 0.045), inner: paintPair(tube([[path[1]![0], path[1]![1] - long * 0.2, z + 0.07], [path[2]![0], path[2]![1], path[2]![2] + 0.07]], 0.035), NOSE, 0.012) };
};
/** A scut: a round puff of a tail, and a smaller one on it once it is grown. */
const scut = (y: number, r: number, more: boolean, z = -0.2): NonNullable<Form["tail"]> => ({ pivot: [0, y, z], parts: [part(ball([0, 0.02, -0.06], r), WHITE), ...(more ? [part(ball([0.03, 0.02 + r * 0.8, -0.09], r * 0.7), WHITE, 0.03)] : [])], paints: [], speed: 10, swing: 0.3 });
/** A lick of fur on its brow, pushed over by the wind. */
const lick = (y: number, z = 0): Part => part(tube([[0, y, z + 0.14], [0.06, y + 0.08, z + 0.09], [0.14, y + 0.09, z + 0.02]], [0.055, 0.02]), DEEP, 0.04);

const baby = (): Form => {
  const d = dumpling(SKY, WHITE);
  const e = ears(0.66, 0.2, 0.2);
  return {
    parts: [...d.parts, e.solid, ...muzzle(0.4, 0.275, WHITE, NOSE, 0.85)],
    gait: "hop",
    arms: d.arms,
    feet: d.feet,
    paints: [paint(ball([0, 0.2, 0.17], [0.13, 0.13, 0.1]), WHITE, 0.03), e.inner, d.cheek],
    eyes: { ...d.eyes, y: 0.5 },
    mouth: 0.375,
    tail: scut(0.16, 0.07, false),
    wing: d.wing,
    top: 0.9,
  };
};

const hare = (tall: number, long: number, blown: number, more: boolean): Form => {
  const e = ears(0.86 + tall, long, blown);
  return {
    parts: [part(ball([0, 0.27 + tall / 2, -0.02], [0.24 + tall * 0.1, 0.27 + tall / 2, 0.23]), SKY), part(ball([0, 0.63 + tall, 0.04], [0.32, 0.28, 0.28]), SKY, 0.06), e.solid, lick(0.87 + tall), ...muzzle(0.565 + tall, 0.295, WHITE, NOSE)],
    gait: "hop",
    arms: { pivot: [0.18, 0.37 + tall * 0.7, 0.11], tip: [0.1, 0.32 + tall * 0.7, 0.25], reach: [1.25, 1.15], parts: [part(limb([0.18, 0.36 + tall * 0.7, 0.12], [0.1, 0.32 + tall * 0.7, 0.23], 0.06, 0.055), SKY)] },
    feet: longFeet(0.15 + tall * 0.1, SKY, WHITE),
    paints: [paint(ball([0, 0.27 + tall / 2, 0.2], [0.14, 0.18 + tall / 2, 0.1]), WHITE, 0.03), e.inner, cheeks(0.23, 0.55 + tall, 0.21)],
    eyes: { x: 0.14, y: 0.67 + tall, r: 0.047 },
    mouth: 0.545 + tall,
    tail: scut(0.18, 0.09 + tall * 0.2, more),
    wing: { at: [0.16, 0.42 + tall * 0.6, -0.14] },
    top: 0.86 + tall + long * (1 - blown * 0.35) + 0.04,
  };
};

/** Grown, it is down on four long legs and made to run, its ears flat out behind it. */
const runner = (crowned: boolean): Form => {
  const e = ears(0.8, crowned ? 0.58 : 0.5, 1.15, 0.24);
  return {
    ...fourLegs(SKY, WHITE, 0.15, 0.3, 0.14, -0.28, 0.07),
    parts: [part(ball([0, 0.44, -0.06], [0.22, 0.2, 0.36]), SKY), part(ball([0, 0.46, -0.3], [0.25, 0.25, 0.22]), SKY, 0.08)],
    head: { pivot: [0, 0.52, 0.18], parts: [part(ball([0, 0.66, 0.28], [0.27, 0.24, 0.24]), SKY, 0.05), e.solid, lick(0.86, 0.22), ...muzzle(0.6, 0.5, WHITE, NOSE)] },
    paints: [paint(ball([0, 0.28, -0.1], [0.2, 0.12, 0.42]), WHITE, 0.03), e.inner, cheeks(0.2, 0.59, 0.43, 0.05)],
    eyes: { x: 0.125, y: 0.7, r: 0.046 },
    mouth: 0.58,
    tail: scut(0.52, 0.11, true, -0.5),
    wing: { at: [0.19, 0.52, -0.1] },
    boxes: { body: BODY, head: NOSED },
    top: 1.24,
  };
};

export const twirlo = line({ name: "Twirlo", element: "wind", colour: SKY }, baby, () => hare(0, 0.36, 0.45, false), runner);
