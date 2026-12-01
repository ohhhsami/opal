// The shapes a flat part is cut as (plan/38-figure-look.md), as outlines: plain numbers, so they run and test
// without a GPU. A shape is drawn in a box `w` wide and `h` tall about its middle, x to the right and y up.
import type { FlatShape, ShapeSays } from "@egg/schema";

export type P2 = [number, number];
/** An outline: the outside going anticlockwise, and each hole going clockwise. */
export type Cut = { outer: P2[]; holes: P2[][] };
/** A picture in squares: which squares are filled, and with which character. Row 0 is the top. */
export type Grid = { cols: number; rows: number; cell: number; at(col: number, row: number): string | null };

const TAU = Math.PI * 2;

function ellipse(rx: number, ry: number, n: number, from = 0, sweep = TAU, closed = true): P2[] {
  const out: P2[] = [];
  const steps = closed ? n : n + 1;
  for (let i = 0; i < steps; i++) {
    const a = from + (sweep * i) / n;
    out.push([Math.cos(a) * rx, Math.sin(a) * ry]);
  }
  return out;
}

/** A box with round corners. At `round` 1 its short sides are half circles. */
function box(w: number, h: number, round: number): P2[] {
  const r = (Math.min(w, h) / 2) * Math.min(1, Math.max(0, round));
  if (r < 1e-4) return [[w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2], [-w / 2, -h / 2]];
  const out: P2[] = [];
  const corners: [number, number, number][] = [[w / 2 - r, -h / 2 + r, -Math.PI / 2], [w / 2 - r, h / 2 - r, 0], [-w / 2 + r, h / 2 - r, Math.PI / 2], [-w / 2 + r, -h / 2 + r, Math.PI]];
  for (const [cx, cy, from] of corners) for (let i = 0; i <= 7; i++) out.push([cx + Math.cos(from + (Math.PI / 2) * (i / 7)) * r, cy + Math.sin(from + (Math.PI / 2) * (i / 7)) * r]);
  return out;
}

/** Part of a ring, hanging like a smile, with round ends: a drawn stroke. */
function arc(w: number, h: number, hole: number, sweep: number): P2[] {
  const s = (Math.min(360, Math.max(10, sweep)) * Math.PI) / 180;
  if (s >= TAU - 1e-3) return ellipse(w / 2, h / 2, 40);
  const n = Math.max(6, Math.round((s / TAU) * 40));
  const from = -Math.PI / 2 - s / 2;
  const outer = ellipse(w / 2, h / 2, n, from, s, false);
  const inner = ellipse((w / 2) * hole, (h / 2) * hole, n, from, s, false).reverse();
  // Each end is closed with half a circle as wide as the stroke.
  const cap = (a: P2, b: P2): P2[] => {
    const [mx, my] = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    const r = Math.hypot(a[0] - b[0], a[1] - b[1]) / 2;
    const start = Math.atan2(a[1] - my, a[0] - mx);
    return [1, 2, 3, 4, 5].map((i) => [mx + Math.cos(start + (Math.PI * i) / 6) * r, my + Math.sin(start + (Math.PI * i) / 6) * r] as P2);
  };
  return [...outer, ...cap(outer[outer.length - 1]!, inner[0]!), ...inner, ...cap(inner[inner.length - 1]!, outer[0]!)];
}

function star(w: number, h: number, points: number, hole: number): P2[] {
  const out: P2[] = [];
  for (let i = 0; i < points * 2; i++) {
    const a = Math.PI / 2 + (Math.PI * i) / points;
    const r = i % 2 === 0 ? 1 : 1 - hole;
    out.push([(Math.cos(a) * r * w) / 2, (Math.sin(a) * r * h) / 2]);
  }
  return out;
}

function heart(w: number, h: number): P2[] {
  const out: P2[] = [];
  for (let i = 0; i < 48; i++) {
    const t = (TAU * i) / 48;
    out.push([(Math.sin(t) ** 3 * w) / 2, ((13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t) + 2.5) / 29.5) * h]);
  }
  // The curve runs clockwise.
  return out.reverse();
}

/** A drop: round below, drawn to a point above. */
function drop(w: number, h: number): P2[] {
  const out: P2[] = [];
  for (let i = 0; i < 40; i++) {
    const t = (TAU * i) / 40 - Math.PI / 2;
    const up = Math.max(0, Math.sin(t));
    out.push([(Math.cos(t) * (1 - up ** 2.2 * 0.98) * w) / 2, ((Math.sin(t) * (1 + up * 0.5) - 0.25) * h) / 2.5 + 0]);
  }
  return out;
}

/** A crescent, open to the right. */
function moon(w: number, h: number): P2[] {
  const out: P2[] = [];
  const open = 1.05;
  for (let i = 0; i <= 28; i++) {
    const a = open + ((TAU - 2 * open) * i) / 28;
    out.push([(Math.cos(a) * w) / 2, (Math.sin(a) * h) / 2]);
  }
  // Back along a shallower curve through the inside.
  const [tx, ty] = [Math.cos(open), Math.sin(open)];
  for (let i = 1; i < 16; i++) {
    const t = -1 + (2 * i) / 16;
    out.push([((tx - 0.62 * (1 - t * t)) * w) / 2, (-t * ty * h) / 2]);
  }
  return out;
}

const area = (ring: P2[]): number => ring.reduce((sum, p, i) => sum + p[0] * ring[(i + 1) % ring.length]![1] - ring[(i + 1) % ring.length]![0] * p[1], 0) / 2;
const anticlockwise = (ring: P2[]): P2[] => (area(ring) < 0 ? [...ring].reverse() : ring);

/** The outline of a shape `w` wide and `h` tall. A picture in squares has none: see `gridOf`. */
export function cutOf(shape: FlatShape, w: number, h: number, says: ShapeSays): Cut {
  const hole = says.hole ?? 0.5;
  switch (shape) {
    case "box":
      return { outer: box(w, h, says.round ?? 0.3), holes: [] };
    case "ring":
      return { outer: ellipse(w / 2, h / 2, 40), holes: hole > 0.02 ? [ellipse((w / 2) * hole, (h / 2) * hole, 32).reverse()] : [] };
    case "arc":
      return { outer: anticlockwise(arc(w, h, hole, says.sweep ?? 150)), holes: [] };
    case "star":
      return { outer: star(w, h, says.points ?? 5, hole), holes: [] };
    case "heart":
      return { outer: anticlockwise(heart(w, h)), holes: [] };
    case "drop":
      return { outer: anticlockwise(drop(w, h)), holes: [] };
    case "moon":
      return { outer: anticlockwise(moon(w, h)), holes: [] };
    case "poly":
      return { outer: anticlockwise((says.path ?? [[0, 1], [-1, -1], [1, -1]]).map(([x, y]) => [(x * w) / 2, (y * h) / 2] as P2)), holes: [] };
    default:
      return { outer: ellipse(w / 2, h / 2, 40), holes: [] };
  }
}

/** A picture in squares, fitted into `w` by `h` with square squares. */
export function gridOf(w: number, h: number, says: ShapeSays): Grid {
  const lines = says.rows?.length ? says.rows : ["x"];
  const cols = Math.max(1, ...lines.map((r) => r.length));
  const rows = lines.length;
  const cell = Math.min(w / cols, h / rows);
  return { cols, rows, cell, at: (c, r) => {
    const ch = lines[r]?.[c];
    return ch === undefined || ch === "." || ch === " " ? null : ch;
  } };
}

/**
 * The way out at each corner of a ring, long enough that both edges meeting there move out by one: the line round
 * a flat shape keeps its corners. A corner too sharp to bear that is cut short.
 */
export function waysOut(ring: P2[]): P2[] {
  const n = ring.length;
  const normal = (a: P2, b: P2): P2 => {
    const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
    const l = Math.hypot(dx, dy) || 1;
    return [dy / l, -dx / l];
  };
  return ring.map((p, i) => {
    const before = normal(ring[(i + n - 1) % n]!, p);
    const after = normal(p, ring[(i + 1) % n]!);
    const [x, y] = [before[0] + after[0], before[1] + after[1]];
    const l = Math.hypot(x, y);
    if (l < 1e-6) return before;
    const reach = Math.min(2 / (l * l), 2.4 / l);
    return [x * reach, y * reach] as P2;
  });
}
