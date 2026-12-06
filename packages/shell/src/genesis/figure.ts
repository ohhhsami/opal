// The giant of the last step of setup (plan/48-onboarding.md): a person with a head, a body and a slight hand
// held under Opal, with no face. It is a shape and nothing else: rounded parts run together. The scene makes a
// skin from the shape (surface.ts, body.ts) and lights points found inside it as stars (giant.ts). No model
// file and no picture.
type V = readonly [number, number, number];
/** A rounded limb or a ball. `k` is how far it runs into its neighbours: less for the hand, which is fine work. */
type Part = { a: V; b: V; ra: number; rb: number; k?: number } | { c: V; r: V; k?: number };

/** Where Opal floats, in the figure's own measure (a head is about 1 across its half), and Opal's size there. */
const OPAL: V = [-0.75, 0.35, -2.7];
const OPAL_R = 0.25;
/** The figure's measure to the scene's, where Opal has a radius of 1. */
export const GIANT_SCALE = 1 / OPAL_R;
/** How far the parts run into each other. */
const BLEND = 0.2;
/** How deep inside a point is fully "inside", for the bright edge. */
const EDGE = 0.24;

const limb = (a: V, b: V, ra: number, rb = ra, k?: number): Part => (k === undefined ? { a, b, ra, rb } : { a, b, ra, rb, k });
const ball = (c: V, r: V, k?: number): Part => (k === undefined ? { c, r } : { c, r, k });
/** How far the parts of the hand run together. */
const FINE = 0.05;

const plus = (a: V, b: V, k = 1): V => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const unit = (v: V): V => { const l = Math.hypot(v[0], v[1], v[2]); return [v[0] / l, v[1] / l, v[2] / l]; };
const cross = (a: V, b: V): V => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const turn = (degrees: number): number => (degrees * Math.PI) / 180;

/** The giant faces -z. Its left arm reaches round before its chest, the hand open under Opal, palm up. */
const WRIST: V = [-1.2, -0.27, -2.5];
const ELBOW: V = [-2.9, -1.0, -1.45];
/** The hand's own directions: along the fingers, across the palm from the first finger to the last, and up out of it. */
const ALONG = unit([1, 0.12, -0.45]);
const ACROSS = unit(cross(ALONG, [0, 1, 0]));
const UP = cross(ACROSS, ALONG);
const hand = (along: number, across: number, up = 0): V => plus(plus(plus(WRIST, ALONG, along), ACROSS, across), UP, up);
/** How far the palm's parts run together, softer than the fingers. */
const SOFT = 0.1;

/** The four fingers, first to last: where each sits across the palm, how long its palm bone and it are, how it fans and curls. */
const FINGERS = [
  { across: -0.25, palm: 0.75, long: 0.66, fan: -5, curl: 0.85, thick: 1 },
  { across: -0.083, palm: 0.79, long: 0.72, fan: -1.5, curl: 1, thick: 1 },
  { across: 0.083, palm: 0.76, long: 0.67, fan: 2, curl: 1.1, thick: 0.96 },
  { across: 0.245, palm: 0.69, long: 0.53, fan: 6, curl: 1.3, thick: 0.86 },
] as const;

/** One finger and the bone of the palm behind it: held nearly straight, curving up a little, as a hand at rest does. */
function finger(f: (typeof FINGERS)[number]): Part[] {
  const lift = 0.035 * Math.abs(f.across / 0.25);
  const knuckle = hand(f.palm, f.across, lift);
  const out: Part[] = [limb(hand(0.14, f.across * 0.72), knuckle, 0.105, 0.092 * f.thick, SOFT)];
  let from = knuckle;
  const bones = [[0.45, 9, 0.078, 0.071], [0.3, 24, 0.071, 0.064], [0.25, 37, 0.064, 0.055]] as const;
  for (const [share, bend, ra, rb] of bones) {
    const up = turn(bend * f.curl), aside = turn(f.fan);
    const way = plus(plus(plus([0, 0, 0], ALONG, Math.cos(up) * Math.cos(aside)), ACROSS, Math.cos(up) * Math.sin(aside)), UP, Math.sin(up));
    const to = plus(from, way, share * f.long);
    out.push(limb(from, to, ra * f.thick, rb * f.thick, FINE));
    from = to;
  }
  return out;
}

/** How far the trunk's parts and the shoulders run together: more than the limbs, so it is one shape with no waist drawn in. */
const TRUNK = 0.3;
const SHOULDER: V = [-1.7, 0.62, 0];
/** Where the forearm is fullest, a third of the way down from the elbow. */
const FORE: V = plus(ELBOW, plus(hand(-0.25, 0), ELBOW, -1), 0.36);

const BODY: Part[] = [
  // The head, bowed a little to Opal: a skull and a jaw, and no face.
  ball([0, 2.72, -0.22], [0.78, 0.95, 0.92]),
  ball([0, 2.2, -0.42], [0.56, 0.78, 0.66]),
  // The neck, and the slope from it down to each shoulder.
  limb([0, 1.0, 0.05], [0, 2.0, -0.2], 0.4, 0.33),
  limb([0, 1.45, 0], [-1.3, 1.02, 0], 0.3, 0.42, TRUNK),
  limb([0, 1.45, 0], [1.3, 1.02, 0], 0.3, 0.42, TRUNK),
  ball([-1.62, 0.7, 0], [0.5, 0.58, 0.5], TRUNK),
  ball([1.62, 0.7, 0], [0.5, 0.58, 0.5], TRUNK),
  // The trunk: four rounds close together, so it narrows evenly from the chest to the waist and is flat in front.
  ball([0, 0.15, 0], [1.55, 1.3, 0.72], TRUNK),
  ball([0, -0.95, 0], [1.44, 1.3, 0.7], TRUNK),
  ball([0, -2.05, 0], [1.34, 1.3, 0.7], TRUNK),
  ball([0, -3.2, 0], [1.4, 1.2, 0.8], TRUNK),
  // The arm at rest, close by the side.
  limb([1.7, 0.62, 0], [2.1, -1.75, 0.1], 0.46, 0.36),
  limb([2.1, -1.75, 0.1], [2.0, -3.9, -0.4], 0.35, 0.2),
  // The arm that holds: out from the shoulder to the elbow, then in along the forearm, which thins to the wrist.
  limb(SHOULDER, ELBOW, 0.46, 0.36),
  limb(ELBOW, FORE, 0.36, 0.32),
  limb(FORE, hand(-0.02, 0), 0.32, 0.105, 0.12),
];
const HAND: Part[] = [
  // The wrist, slight and wider than it is deep, opening into the two pads at the heel of the palm. Its parts
  // begin inside the forearm, which comes up from below, so no rounded end shows.
  limb(hand(-0.32, -0.07, -0.07), hand(0.25, -0.14), 0.1, 0.118, SOFT),
  limb(hand(-0.32, 0.07, -0.07), hand(0.25, 0.14), 0.1, 0.118, SOFT),
  limb(hand(-0.1, 0), hand(0.3, 0), 0.1, 0.095, SOFT),
  limb(hand(0, -0.13, -0.02), hand(0.44, -0.29, 0.01), 0.1, 0.112, SOFT),
  limb(hand(0, 0.13, -0.02), hand(0.42, 0.27, 0.015), 0.1, 0.102, SOFT),
  ...FINGERS.flatMap(finger),
  // The thumb, lying out beside the first finger.
  limb(hand(0.36, -0.33, 0.01), hand(0.66, -0.47, 0.06), 0.098, 0.082, 0.07),
  limb(hand(0.66, -0.47, 0.06), hand(0.93, -0.52, 0.14), 0.08, 0.062, FINE),
];
const PARTS: Part[] = [...BODY, ...HAND];

function distance(p: Part, x: number, y: number, z: number): number {
  if ("c" in p) {
    const ax = (x - p.c[0]) / p.r[0], ay = (y - p.c[1]) / p.r[1], az = (z - p.c[2]) / p.r[2];
    const k0 = Math.hypot(ax, ay, az);
    if (k0 < 1e-5) return -Math.min(p.r[0], p.r[1], p.r[2]);
    return (k0 * (k0 - 1)) / Math.hypot(ax / p.r[0], ay / p.r[1], az / p.r[2]);
  }
  const bx = p.b[0] - p.a[0], by = p.b[1] - p.a[1], bz = p.b[2] - p.a[2];
  const px = x - p.a[0], py = y - p.a[1], pz = z - p.a[2];
  const h = Math.min(1, Math.max(0, (px * bx + py * by + pz * bz) / (bx * bx + by * by + bz * bz)));
  return Math.hypot(px - bx * h, py - by * h, pz - bz * h) - (p.ra + (p.rb - p.ra) * h);
}

/** How far a point is from the giant's surface (negative inside), and which part is nearest. */
export function giantAt(x: number, y: number, z: number): { d: number; part: number } {
  let d = Infinity, near = Infinity, part = 0;
  for (let i = 0; i < PARTS.length; i++) {
    const di = distance(PARTS[i]!, x, y, z);
    if (di < near) { near = di; part = i; }
    const k = PARTS[i]!.k ?? BLEND;
    const h = Math.max(k - Math.abs(d - di), 0) / k;
    d = Math.min(d, di) - (h * h * k) / 4;
  }
  return { d, part };
}

/** The figure's measure to the scene's: Opal at the middle with a radius of 1. */
export const toScene = (x: number, y: number, z: number): [number, number, number] => [(x - OPAL[0]) * GIANT_SCALE, (y - OPAL[1]) * GIANT_SCALE, (z - OPAL[2]) * GIANT_SCALE];

export type Field = (x: number, y: number, z: number) => number;
/** The distance to some of the parts, looking only at those near the point. Far from all of them it is 1. */
function fieldOf(parts: Part[], pad: number): Field {
  const boxes = parts.map((p) => {
    const b = boxOf(p);
    return [b.lo[0] - pad, b.lo[1] - pad, b.lo[2] - pad, b.lo[0] + b.size[0] + pad, b.lo[1] + b.size[1] + pad, b.lo[2] + b.size[2] + pad] as const;
  });
  return (x, y, z) => {
    let d = 1;
    for (let i = 0; i < parts.length; i++) {
      const b = boxes[i]!;
      if (x < b[0] || y < b[1] || z < b[2] || x > b[3] || y > b[4] || z > b[5]) continue;
      const di = distance(parts[i]!, x, y, z);
      const k = parts[i]!.k ?? BLEND;
      const h = Math.max(k - Math.abs(d - di), 0) / k;
      d = Math.min(d, di) - (h * h * k) / 4;
    }
    return d;
  };
}

/** The box the hand's skin is made in: round every part of the hand, with a little room. */
const HAND_CELL = 0.022;
const ROOM = 0.14;
const reach = (p: Part, axis: 0 | 1 | 2, side: -1 | 1): number => ("c" in p ? p.c[axis] + side * p.r[axis] : side * Math.max(side * p.a[axis] + p.ra, side * p.b[axis] + p.rb));
const edge = (axis: 0 | 1 | 2, side: -1 | 1): number => side * Math.max(...HAND.map((p) => side * reach(p, axis, side))) + side * ROOM;
const HAND_LO: V = [edge(0, -1), edge(1, -1), edge(2, -1)];
const HAND_HI: V = [edge(0, 1), edge(1, 1), edge(2, 1)];
const HAND_CELLS: V = [Math.ceil((HAND_HI[0] - HAND_LO[0]) / HAND_CELL), Math.ceil((HAND_HI[1] - HAND_LO[1]) / HAND_CELL), Math.ceil((HAND_HI[2] - HAND_LO[2]) / HAND_CELL)];
const whole = fieldOf(PARTS, 0.1);

/**
 * The two pieces the giant's skin is made in: the body coarsely, the hand finely. Each is a box of cells. The
 * body's leaves out what lies well inside the hand's box (`not`), where its cells are too coarse for fingers.
 * The forearm comes into that box from the giant's side, from below and from behind, so those sides overlap.
 */
export const SKINS: { field: Field; lo: V; cells: V; cell: number; not?: { lo: V; hi: V } }[] = [
  {
    field: whole, lo: [-3.5, -4.7, -3.9], cells: [97, 126, 72], cell: 0.07,
    not: { lo: [HAND_LO[0] + 0.1, HAND_LO[1] + 0.1, HAND_LO[2] - 1], hi: [HAND_HI[0] + 1, HAND_HI[1] + 1, HAND_HI[2] - 0.1] },
  },
  { field: whole, lo: HAND_LO, cells: HAND_CELLS, cell: HAND_CELL },
];

type Box = { lo: V; size: V };
function boxOf(p: Part): Box {
  const pad = BLEND;
  if ("c" in p) return { lo: [p.c[0] - p.r[0] - pad, p.c[1] - p.r[1] - pad, p.c[2] - p.r[2] - pad], size: [2 * (p.r[0] + pad), 2 * (p.r[1] + pad), 2 * (p.r[2] + pad)] };
  const r = Math.max(p.ra, p.rb) + pad;
  const lo: V = [Math.min(p.a[0], p.b[0]) - r, Math.min(p.a[1], p.b[1]) - r, Math.min(p.a[2], p.b[2]) - r];
  return { lo, size: [Math.abs(p.a[0] - p.b[0]) + 2 * r, Math.abs(p.a[1] - p.b[1]) + 2 * r, Math.abs(p.a[2] - p.b[2]) + 2 * r] };
}

/** A small repeatable source of numbers from 0 to 1, so the giant is the same every time. */
function numbers(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export type GiantPoints = {
  /** Four numbers a point: where it is in the scene, and how deep inside (0 at the surface, 1 well in). */
  data: Float32Array;
  filled: number;
  /** Finds more points for about this long. True once every point is found. */
  more(ms: number): boolean;
};

/**
 * Points spread evenly through the giant, in the scene's own measure with Opal at the middle. Any first part
 * of them is itself an even spread, so fewer can be drawn. Found a little at a time, so no frame waits on it.
 */
export function giantPoints(count: number, seed = 7): GiantPoints {
  const rand = numbers(seed);
  const boxes = PARTS.map(boxOf);
  const sums: number[] = [];
  let total = 0;
  for (const b of boxes) { total += b.size[0] * b.size[1] * b.size[2]; sums.push(total); }
  const out: GiantPoints = {
    data: new Float32Array(count * 4),
    filled: 0,
    more(ms) {
      const until = performance.now() + ms;
      while (out.filled < count) {
        for (let n = 0; n < 400 && out.filled < count; n++) {
          const pick = rand() * total;
          let j = 0;
          while (sums[j]! < pick) j++;
          const b = boxes[j]!;
          const x = b.lo[0] + rand() * b.size[0], y = b.lo[1] + rand() * b.size[1], z = b.lo[2] + rand() * b.size[2];
          const at = giantAt(x, y, z);
          if (at.d >= 0 || at.part !== j) continue;
          const deep = Math.min(1, -at.d / EDGE);
          const o = out.filled * 4;
          const p = toScene(x, y, z);
          out.data[o] = p[0]; out.data[o + 1] = p[1]; out.data[o + 2] = p[2];
          out.data[o + 3] = deep;
          out.filled++;
        }
        if (performance.now() > until) break;
      }
      return out.filled >= count;
    },
  };
  return out;
}
