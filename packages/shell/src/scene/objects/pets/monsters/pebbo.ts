// Pebbo, stone: a wombat with a back of rock. The newborn is one warm stone of a cub with a single slab on its
// crown. Once it is up on four feet the slabs run down its spine, and the grown one's stand up like a ridge of hills.
import type { Form } from "../form.ts";
import { ball, box, paint, pair, part } from "../sdf.ts";
import type { Paint, Part } from "../sdf.ts";
import { cheeks, fourLegs, hangingArms, line, sideArms, stubFeet, walkingFeet } from "./kit.ts";
import { above, band, below, both } from "./shapes.ts";

const CLAY = "#F59A6B";
const SEAM = "#FFC49C";
const BAKED = "#DE7448";

/** A stone: a block worn round at its edges, set a little askew. */
const stone = (y: number, z: number, wide: number, high: number, deep: number, color: string, lean = 0): Part => part(box([0, y, z], [wide, high, deep], Math.min(high, deep) * 0.66, [0, 0, lean]), color, 0.02);
/** The layers a stone was laid down in: a seam running round it, between `from` and `to` so it stays on its own stone. */
const seams = (from: number, to: number, ...at: number[]): Paint[] => at.map((y, i) => paint(both(band(y, 0.02, 0.014, 2 + i), both(above(from), below(to))), SEAM, 0.008));
/** Small round ears and a broad flat nose. */
const cub = (y: number, z: number, wide: number, top: number): Part[] => [pair(ball([wide * 0.72, top, z - 0.14], [0.07, 0.065, 0.05]), BAKED, 0.03), part(ball([0, y, z], [0.062, 0.04, 0.03]), BAKED, 0.012)];

const baby = (): Form => ({
  parts: [stone(0.265, 0, 0.3, 0.265, 0.265, CLAY), part(ball([0, 0.52, -0.06], [0.14, 0.07, 0.12]), BAKED, 0.05), ...cub(0.265, 0.265, 0.3, 0.5)],
  gait: "waddle",
  arms: sideArms([0.27, 0.31, 0.03], BAKED, 0.1, 0.075, 0.05),
  feet: stubFeet(0.13, BAKED),
  paints: [...seams(0.05, 0.5, 0.44), cheeks(0.215, 0.23, 0.18, 0.05)],
  eyes: { x: 0.135, y: 0.32, r: 0.05 },
  mouth: 0.195,
  wing: { at: [0.2, 0.3, -0.14] },
  top: 0.65,
});

/** Up on four feet: a block of a trunk, a block of a head, and the cairn on its back. */
const walker = (k: number, stack: Part[], top: number): Form => {
  const head = 0.5 * k + 0.02;
  return {
    ...fourLegs(BAKED, BAKED, 0.17 * k, 0.24 * k, 0.17 * k, -0.25 * k, 0.072 * k),
    parts: [stone(0.34 * k, -0.06, 0.27 * k, 0.19 * k, 0.33 * k, CLAY), ...stack],
    head: { pivot: [0, 0.4 * k, 0.2], parts: [stone(head, 0.29, 0.25 * k, 0.2 * k, 0.2 * k, CLAY, 0.03), ...cub(head - 0.045, 0.29 + 0.2 * k, 0.25 * k, head + 0.19 * k)] },
    paints: [...seams(0.18 * k, 0.5 * k, 0.44 * k), cheeks(0.19 * k, head - 0.06, 0.4, 0.05)],
    eyes: { x: 0.115 * k, y: head + 0.035, r: 0.046 },
    mouth: head - 0.115,
    tail: { pivot: [0, 0.36 * k, -0.37 * k], parts: [part(ball([0, 0.01, -0.03], [0.07, 0.06, 0.06]), BAKED)], paints: [], speed: 9, swing: 0.3 },
    wing: { at: [0.2 * k, 0.44 * k, -0.12] },
    top,
  };
};

/** Humps of rock down its spine, from its shoulders back, grown out of it: each is how far along (z), how high it stands and how wide. */
const ridge = (y: number, ...humps: (readonly [number, number, number])[]): Part[] => humps.map(([z, high, wide]) => part(ball([0, y, z], [wide, high, 0.12]), BAKED, 0.05));

const middle = (): Form => walker(1, ridge(0.52, [0.03, 0.1, 0.16], [-0.15, 0.13, 0.18], [-0.31, 0.09, 0.14]), 0.74);
// Grown, it stands up: a block of a body on two feet, with rock for shoulders and rock down its back.
const grown = (crowned: boolean): Form => ({
  parts: [
    stone(0.4, -0.02, 0.31, 0.38, 0.27, CLAY),
    stone(0.93, 0.04, 0.27, 0.21, 0.23, CLAY, 0.03),
    ...cub(0.885, 0.27, 0.27, 1.12),
    pair(ball([0.31, 0.72, -0.04], [0.15, 0.13, 0.15]), BAKED, 0.05),
    ...[0.9, 0.66, 0.42].map((y, i) => part(ball([0, y, -0.27 + i * 0.01], [0.13, crowned ? 0.14 : 0.115, 0.1]), BAKED, 0.05)),
  ],
  gait: "stride",
  arms: hangingArms([0.34, 0.62, 0.02], BAKED, BAKED, 0.27),
  feet: walkingFeet(0.17, BAKED, BAKED),
  paints: [...seams(0.1, 0.74, 0.28, 0.54), cheeks(0.2, 0.86, 0.25, 0.05)],
  eyes: { x: 0.125, y: 0.97, r: 0.046 },
  mouth: 0.82,
  tail: { pivot: [0, 0.2, -0.27], parts: [part(ball([0, 0.01, -0.03], [0.08, 0.07, 0.07]), BAKED)], paints: [], speed: 9, swing: 0.3 },
  wing: { at: [0.22, 0.62, -0.2] },
  top: 1.2,
});

export const pebbo = line({ name: "Pebbo", element: "stone", colour: CLAY }, baby, middle, grown);
