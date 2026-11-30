// A body against boxes: what stops it sideways and what holds it up (plan/36-own-worlds.md). Everything collides as
// a box. Sideways, a turned box is the upright box that holds it; from above, it is its real top face, so a ramp is
// stood on where the feet are and not at its highest corner. Pure: numbers in, numbers out.
import type { V3 } from "./model.ts";

/** A box somewhere: its middle, its size, its turn in radians (x, then y, then z, as the scene draws it). */
export type Solid = { at: V3; size: V3; turn: V3; rows?: number[] | null; reach?: V3 };

export const halfOf = (size: V3): V3 => ({ x: Math.max(0.05, size.x / 2), y: Math.max(0.05, size.y / 2), z: Math.max(0.05, size.z / 2) });

/** The nine numbers of a turn, row by row. Null when there is none: most things stand square. */
export function rowsOf(turn: V3): number[] | null {
  if (!turn.x && !turn.y && !turn.z) return null;
  const a = Math.cos(turn.x), b = Math.sin(turn.x), c = Math.cos(turn.y), d = Math.sin(turn.y), e = Math.cos(turn.z), f = Math.sin(turn.z);
  return [c * e, -c * f, d, a * f + b * e * d, a * e - b * f * d, -b * c, b * f - a * e * d, b * e + a * f * d, a * c];
}
const rows = (s: Solid): number[] | null => (s.rows !== undefined ? s.rows : rowsOf(s.turn));

/** Half the size of the upright box that holds a turned one. */
export function reachOf(size: V3, turn: V3, m: number[] | null = rowsOf(turn)): V3 {
  const h = halfOf(size);
  if (!m) return h;
  return {
    x: Math.abs(m[0]!) * h.x + Math.abs(m[1]!) * h.y + Math.abs(m[2]!) * h.z,
    y: Math.abs(m[3]!) * h.x + Math.abs(m[4]!) * h.y + Math.abs(m[5]!) * h.z,
    z: Math.abs(m[6]!) * h.x + Math.abs(m[7]!) * h.y + Math.abs(m[8]!) * h.z,
  };
}
const reach = (s: Solid): V3 => s.reach ?? reachOf(s.size, s.turn, rows(s));

export type TopOpts = { padX?: number; padZ?: number; edge?: number; surface?: number; minUp?: number };

/**
 * How high a box's top face is under a point, or null when the point is off the face or the face is too steep to
 * stand on. `padX` and `padZ` let a body's feet overhang the edge by half its width.
 */
export function topAt(s: Solid, x: number, z: number, opts: TopOpts = {}): number | null {
  const h = halfOf(s.size);
  const edge = Math.max(0.0001, opts.edge ?? 0.0001);
  const padX = Math.max(0, opts.padX ?? 0), padZ = Math.max(0, opts.padZ ?? 0);
  const m = rows(s);
  if (!m) return Math.abs(x - s.at.x) > h.x + padX + edge || Math.abs(z - s.at.z) > h.z + padZ + edge ? null : s.at.y + h.y;
  const surface = Math.max(edge, opts.surface ?? 0.01);
  // The face's own up, in the world: the middle column of the turn.
  const nx = m[1]!, ny = m[4]!, nz = m[7]!;
  if (ny <= Math.max(0.0001, opts.minUp ?? 0.2)) return null;
  const tx = s.at.x + nx * h.y, ty = s.at.y + ny * h.y, tz = s.at.z + nz * h.y;
  const y = ty - (nx * (x - tx) + nz * (z - tz)) / ny;
  if (!Number.isFinite(y)) return null;
  // Back into the box's own axes, to see whether the point is on the face.
  const dx = x - s.at.x, dy = y - s.at.y, dz = z - s.at.z;
  const lx = m[0]! * dx + m[3]! * dy + m[6]! * dz, ly = m[1]! * dx + m[4]! * dy + m[7]! * dz, lz = m[2]! * dx + m[5]! * dy + m[8]! * dz;
  if (Math.abs(lx) > h.x + padX + edge || Math.abs(lz) > h.z + padZ + edge || ly < h.y - surface || ly > h.y + surface) return null;
  return y;
}

/** Which side of a box a body is put on when it would be inside it: the side its middle is on, else the way it is going. */
function sideOf(start: number, target: number, centre: number, min: number, max: number, eps: number): number {
  if (start <= centre - eps) return min;
  if (start >= centre + eps) return max;
  const delta = target - start;
  if (delta > eps) return max;
  if (delta < -eps) return min;
  return Math.abs(start - min) <= Math.abs(start - max) ? min : max;
}

/**
 * A sideways move of a body from `start` towards `want`, stopped by whatever is in the way. x is settled first,
 * then z, so the body slides along a wall. Height is not changed. A box whose top is at the feet does not stop it.
 */
export function slide(start: V3, want: V3, bodySize: V3, blockers: readonly Solid[], eps = 0.0001): { at: V3; stopped: { x: boolean; z: boolean } } {
  const body = halfOf(bodySize);
  const at = { x: start.x, y: start.y, z: start.z };
  const stopped = { x: false, z: false };
  for (const axis of ["x", "z"] as const) {
    const other = axis === "x" ? "z" : "x";
    const from = at[axis];
    let next = want[axis];
    for (const b of blockers) {
      const r = reach(b);
      if (Math.abs(want.y - b.at.y) >= body.y + r.y - eps || Math.abs(at[other] - b.at[other]) >= body[other] + r[other] - eps) continue;
      const both = body[axis] + r[axis];
      const min = b.at[axis] - both - eps, max = b.at[axis] + both + eps;
      if (!(Math.max(from, next) > min && Math.min(from, next) < max)) continue;
      stopped[axis] = true;
      next = sideOf(from, next, b.at[axis], min, max, eps);
    }
    at[axis] = next;
  }
  return { at, stopped };
}

export type Support<T extends Solid> = { has: boolean; solid: T | null; top: number; groundY: number; gap: number };
const NONE = { has: false, solid: null, top: NaN, groundY: NaN, gap: Infinity };

/**
 * What holds a body up as it goes from `start` to `want`: the highest top face under it that its feet pass within
 * `tolerance` of at any height between the two. `groundY` is where the body's middle then is.
 */
export function supportOf<T extends Solid>(start: V3, want: V3, bodySize: V3, solids: readonly T[], tolerance = 0.24, eps = 0.0001): Support<T> {
  const body = halfOf(bodySize);
  const reachY = Math.max(eps, tolerance);
  const a = start.y - body.y, b = want.y - body.y;
  const low = Math.min(a, b) - reachY, high = Math.max(a, b) + reachY;
  let best: Support<T> = NONE;
  for (const s of solids) {
    const r = reach(s);
    if (Math.abs(want.x - s.at.x) > body.x + r.x || Math.abs(want.z - s.at.z) > body.z + r.z) continue;
    // A body pressed against a box's side stands a hair outside its edge (`slide`): that is beside it, not on it.
    const top = topAt(s, want.x, want.z, { padX: body.x - eps, padZ: body.z - eps, edge: eps });
    if (top === null || top < low || top > high) continue;
    const gap = Math.abs(b - top);
    if (!best.has || top > best.top + eps || (Math.abs(top - best.top) <= eps && gap < best.gap)) best = { has: true, solid: s, top, groundY: top + body.y, gap };
  }
  return best;
}
