// The back row as the bus and a newcomer meet it (plan/15-spatial-shell.md, "Bus arrival"): where the bus stops
// behind it so no board hides it, and the way a newcomer walks from the bus door round the furniture to what it has
// to do. Plain numbers, taken from the room's layout as it is now.
import { TV } from "../life/layout.ts";
import type { Layout } from "../life/layout.ts";
import { BUS } from "./arrival.ts";
import { TAN_HALF_FOV } from "./constants.ts";

type Pt = { x: number; z: number };
/** A stretch of the row something stands in. `soft` is one that is walked onto, not round: the bean bags. */
export type Block = { x0: number; x1: number; soft?: boolean };
/** The row: the line behind it that is clear to walk along, the line in front of it, and what stands between. */
export type Row = { back: number; front: number; blocks: Block[] };

/** How far behind the back row the bus drives: far, and still seen over the bean bags and the TVs. */
const FAR = 5.4;
/** How much room one needs to walk between two things. */
const GAP = 0.3;

export function rowOf(layout: Layout): Row {
  const blocks: Block[] = [
    { x0: layout.nest.x - layout.nest.r - 0.05, x1: layout.nest.x + layout.nest.r + 0.05, soft: true },
    ...layout.tvs.map((t) => ({ x0: t.x - TV.w / 2 - 0.08, x1: t.x + TV.w / 2 + 0.08 })),
    ...layout.boards.map((b) => ({ x0: b.x - b.w / 2 - 0.07, x1: b.x + b.w / 2 + 0.07 })),
  ].sort((p, q) => p.x0 - q.x0);
  const zs = [layout.nest.z, ...layout.tvs.map((t) => t.z), ...layout.boards.map((b) => b.z)];
  return { back: Math.min(...zs) - 1.25, front: Math.max(...zs) + 0.5, blocks };
}

/**
 * Where the bus stops, and how far off to either side it starts and ends so it comes from out of sight and leaves
 * out of sight. It stands far behind the row, its nose just short of where the first board's edge is seen from the
 * camera (`cam`, looking down the room with this `aspect`), so a board is never in front of it.
 */
export function stopFor(layout: Layout, cam: { x: number; y: number; z: number }, aspect: number): { stop: Pt; from: number; to: number } {
  const first = layout.boards.reduce((a, b) => (b.x < a.x ? b : a));
  const z = Math.min(first.z, layout.nest.z, ...layout.tvs.map((t) => t.z)) - FAR;
  const edge = first.x - first.w / 2 - 0.1;
  // The bus is further off than the board, so the board's edge is seen against it further out from the middle.
  const seen = cam.x + (edge - cam.x) * ((cam.z - (z + BUS.depth / 2)) / (cam.z - first.z));
  const x = Math.min(edge, seen) - 0.12 - BUS.length / 2;
  const wide = Math.hypot(cam.z - z, cam.y) * TAN_HALF_FOV * aspect + BUS.length / 2 + 0.4;
  return { stop: { x, z }, from: Math.max(BUS.length, x - (cam.x - wide)), to: Math.max(BUS.length, cam.x + wide - x) };
}

/**
 * The way in from `from` to `to`, as places to walk through in turn: along the clear line behind the row to a gap
 * in it, through the gap, and out in front; from there the way is open. Already in front, there is nothing to round.
 */
export function wayIn(from: Pt, to: Pt, row: Row): Pt[] {
  if (from.z >= row.front - 0.02) return [];
  // In the row already: on through where it is.
  if (from.z > row.back + 0.02) return [{ x: from.x, z: row.front }];
  // The bean bags are walked onto from behind.
  if (to.z < row.front && row.blocks.some((b) => b.soft && to.x >= b.x0 && to.x <= b.x1)) return [{ x: to.x, z: row.back }];
  // The gaps between what stands there, and the open floor past either end. In each, the place to pass that adds least to the way.
  const edges = [-Infinity, ...row.blocks.flatMap((b) => [b.x0, b.x1]), Infinity];
  let best: { x: number; cost: number } | null = null;
  for (let i = 0; i < edges.length; i += 2) {
    const a = edges[i]! + GAP / 2;
    const b = edges[i + 1]! - GAP / 2;
    if (b < a) continue;
    // Between where it is and where it is going if it can, as near the goal as that allows.
    const x = Math.min(b, Math.max(a, to.x));
    const cost = Math.abs(from.x - x) + Math.abs(x - to.x);
    if (!best || cost < best.cost - 1e-6) best = { x, cost };
  }
  const x = best?.x ?? from.x;
  const out: Pt[] = [];
  if (Math.abs(from.z - row.back) > 0.05 || Math.abs(from.x - x) > 0.05) out.push({ x, z: row.back });
  out.push({ x, z: row.front });
  return out;
}
