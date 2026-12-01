// Shapes the Monsters are sculpted with, beyond the balls and limbs of the ten: curls, arcs, zigzags, and the
// ways two shapes are cut against each other. Plain numbers, so it runs and tests without a GPU.
import { limb } from "../sdf.ts";
import type { Shape, V3 } from "../sdf.ts";

const TAU = Math.PI * 2;
const RIGHT: V3 = [1, 0, 0];
const UP: V3 = [0, 1, 0];

/**
 * A shape that answers cheaply from far away: outside a ball round it, the distance to that ball, which is
 * never more than the true one. Only a point near it pays for the shape itself.
 */
export function near(shape: Shape, c: V3, r: number): Shape {
  return (x, y, z) => {
    const d = Math.hypot(x - c[0], y - c[1], z - c[2]) - r;
    return d > 0.12 ? d : shape(x, y, z);
  };
}

/** How thick a tube is along its length, 0 at its start to 1 at its end. */
export type Girth = number | readonly number[] | ((t: number) => number);

const girthAt = (g: Girth, i: number, n: number): number => {
  if (typeof g === "number") return g;
  const t = n > 1 ? i / (n - 1) : 0;
  if (typeof g === "function") return g(t);
  // A list is spread over the length, however many points the tube has.
  const at = t * (g.length - 1);
  const k = Math.min(g.length - 2, Math.floor(at));
  return g.length === 1 ? g[0]! : g[k]! + (g[k + 1]! - g[k]!) * (at - k);
};

/** A round tube through the points, as thick as `girth` says along the way: a stalk, a horn, a curl, a tongue of flame. */
export function tube(points: readonly V3[], girth: Girth): Shape {
  const n = points.length;
  const r = points.map((_, i) => girthAt(girth, i, n));
  const pieces: Shape[] = [];
  for (let i = 0; i < n - 1; i++) pieces.push(limb(points[i]!, points[i + 1]!, r[i]!, r[i + 1]!));
  const c: [number, number, number] = [0, 0, 0];
  for (const p of points) for (let k = 0; k < 3; k++) c[k]! += p[k]! / n;
  const reach = Math.max(...points.map((p, i) => Math.hypot(p[0] - c[0], p[1] - c[1], p[2] - c[2]) + r[i]!));
  return near((x, y, z) => {
    let d = Infinity;
    for (const piece of pieces) d = Math.min(d, piece(x, y, z));
    return d;
  }, c, reach);
}

const along = (c: V3, u: V3, v: V3, a: number, r: number): V3 => {
  const [cu, sv] = [Math.cos(a) * r, Math.sin(a) * r];
  return [c[0] + u[0] * cu + v[0] * sv, c[1] + u[1] * cu + v[1] * sv, c[2] + u[2] * cu + v[2] * sv];
};

/** Points round part of a circle, from one angle to another (radians, 0 along `u`, a quarter turn along `v`). */
export function arc(c: V3, r: number, from: number, to: number, n: number, u: V3 = RIGHT, v: V3 = UP): V3[] {
  return Array.from({ length: n }, (_, i) => along(c, u, v, from + ((to - from) * i) / (n - 1), r));
}

/** Points winding in from `r0` to `r1` over so many turns: negative turns wind the other way. */
export function spiral(c: V3, r0: number, r1: number, from: number, turns: number, n: number, u: V3 = RIGHT, v: V3 = UP): V3[] {
  return Array.from({ length: n }, (_, i) => {
    const t = i / (n - 1);
    return along(c, u, v, from + turns * TAU * t, r0 + (r1 - r0) * t);
  });
}

/** Points from a to b that step from side to side on the way, `teeth` times, `wide` to each side along `side`. */
export function zigzag(a: V3, b: V3, teeth: number, wide: number, side: V3 = UP): V3[] {
  const out: V3[] = [a];
  for (let i = 1; i <= teeth; i++) {
    const t = (i - 0.5) / teeth;
    const s = (i % 2 ? 1 : -1) * wide;
    out.push([a[0] + (b[0] - a[0]) * t + side[0] * s, a[1] + (b[1] - a[1]) * t + side[1] * s, a[2] + (b[2] - a[2]) * t + side[2] * s]);
  }
  out.push(b);
  return out;
}

/** What is in the first shape and not in the second. */
export const minus = (a: Shape, b: Shape): Shape => (x, y, z) => Math.max(a(x, y, z), -b(x, y, z));
/** What is in both. */
export const both = (a: Shape, b: Shape): Shape => (x, y, z) => Math.max(a(x, y, z), b(x, y, z));
/** What is in any of them, with no melting between. */
export const any = (...shapes: Shape[]): Shape => (x, y, z) => {
  let d = Infinity;
  for (const s of shapes) d = Math.min(d, s(x, y, z));
  return d;
};

/** Everything above a height, or below it. For cutting a paint off level. */
export const above = (h: number): Shape => (_x, y) => h - y;
export const below = (h: number): Shape => (_x, y) => y - h;
/** Everything to the right of a line (+x), for half a mark. */
export const rightOf = (at: number): Shape => (x) => at - x;

/**
 * A band round the body at a height, stepping up and down as it goes round: the stripe of a jumper.
 * `teeth` is how many points it has all the way round.
 */
export function jagged(y0: number, high: number, teeth: number, half: number): Shape {
  return (x, y, z) => {
    const turn = (Math.atan2(x, z) / TAU + 1) * teeth;
    const saw = Math.abs((turn % 1) - 0.5) * 4 - 1;
    return (Math.abs(y - y0 - high * saw) - half) * 0.6;
  };
}

/** A level band round the body at a height, `half` thick each way, rising and falling a little as it goes round. */
export function band(y0: number, half: number, wave = 0, waves = 3): Shape {
  return (x, y, z) => Math.abs(y - y0 - (wave ? wave * Math.sin(Math.atan2(x, z) * waves) : 0)) - half;
}

/** Everything under a broken edge round the body: a line at a height that steps up and down as it goes round. */
export function underEdge(y0: number, high: number, teeth: number): Shape {
  return (x, y, z) => {
    const turn = (Math.atan2(x, z) / TAU + 1) * teeth;
    return (y - y0 - high * (Math.abs((turn % 1) - 0.5) * 4 - 1)) * 0.6;
  };
}
/** Everything over such an edge. */
export const overEdge = (y0: number, high: number, teeth: number): Shape => {
  const under = underEdge(y0, high, teeth);
  return (x, y, z) => -under(x, y, z);
};
