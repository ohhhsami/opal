// Text as card (plan/38-figure-look.md, Letters): each character's strokes cut from card with a round pen, so
// letters take the figure's line, turn to the viewer, trail and show their pictures in turn exactly as any flat
// part does. A stroke is a run of straight pieces; a gentle bend is mitred and a sharp one, like an end, is round.
import type { ShapeSays } from "@egg/schema";
import { point, rgb } from "./build.ts";
import type { Build, Place } from "./build.ts";
import { ADVANCE, CELL, NIB, PITCH, glyph } from "./font.ts";
import type { P2 } from "./shapes.ts";

/** A bend sharper than this is a round corner, not a mitre. */
const SHARP = Math.cos((50 * Math.PI) / 180);
/** Up to this many characters, curves are drawn finely: a face of three is seen large. */
const FEW = 16;

type Colour = readonly [number, number, number];

/** A convex piece of card: its corners anticlockwise, each with its way out, and which of its edges are open to the air. */
function piece(b: Build, corners: P2[], ways: P2[], open: boolean[], thick: number, place: Place, colour: Colour): void {
  const marked = thick <= 0;
  const front = corners.map((p, i) => point(b, p, thick / 2, place, colour, marked ? null : ways[i]!, ways[i]!));
  for (let i = 1; i < corners.length - 1; i++) b.index.push(front[0]!, front[i]!, front[i + 1]!);
  if (marked) return;
  const back = corners.map((p, i) => point(b, p, -thick / 2, place, colour, ways[i]!, ways[i]!));
  for (let i = 1; i < corners.length - 1; i++) b.index.push(back[0]!, back[i + 1]!, back[i]!);
  corners.forEach((_, a) => {
    if (!open[a]) return;
    const n = (a + 1) % corners.length;
    b.index.push(front[a]!, back[a]!, back[n]!, front[a]!, back[n]!, front[n]!);
  });
}

/** A round end or corner: a disc with one corner on `toward`, so it meets the piece beside it. */
function dot(b: Build, at: P2, toward: number, r: number, sides: number, thick: number, place: Place, colour: Colour): void {
  const ways = Array.from({ length: sides }, (_, i) => [Math.cos(toward + (Math.PI * 2 * i) / sides), Math.sin(toward + (Math.PI * 2 * i) / sides)] as P2);
  piece(b, ways.map(([x, y]) => [at[0] + x * r, at[1] + y * r] as P2), ways, ways.map(() => true), thick, place, colour);
}

/** One stroke, `r` each side of its points. */
export function stroke(b: Build, points: P2[], r: number, sides: number, thick: number, place: Place, colour: Colour): void {
  // A dot alone is drawn a little larger than the pen, as a full stop is.
  if (points.length === 1) return dot(b, points[0]!, 0, r * 1.35, sides, thick, place, colour);
  const closed = points.length > 2 && Math.hypot(points[0]![0] - points[points.length - 1]![0], points[0]![1] - points[points.length - 1]![1]) < 1e-6;
  const run = closed ? points.slice(0, -1) : points;
  const count = closed ? run.length : run.length - 1;
  const at = (i: number) => run[((i % run.length) + run.length) % run.length]!;
  /** Which way piece `i` runs. */
  const way = (i: number): P2 => {
    const [p, q] = [at(i), at(i + 1)];
    const l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1;
    return [(q[0] - p[0]) / l, (q[1] - p[1]) / l];
  };
  /** The way out to the left at point `i`, where pieces `i - 1` and `i` meet: mitred, or null where the corner is round. */
  const mitre = (i: number): P2 | null => {
    if (!closed && (i === 0 || i === count)) return null;
    const [u, v] = [way(i - 1), way(i)];
    const along = u[0] * v[0] + u[1] * v[1];
    if (along < SHARP) return null;
    const [x, y] = [-(u[1] + v[1]), u[0] + v[0]];
    const l = Math.hypot(x, y);
    const reach = 2 / (l * l);
    return [x * reach, y * reach];
  };
  for (let i = 0; i < count; i++) {
    const [p, q, d] = [at(i), at(i + 1), way(i)];
    const left: P2 = [-d[1], d[0]];
    const [from, to] = [mitre(i) ?? left, mitre(i + 1) ?? left];
    const ways: P2[] = [[-from[0], -from[1]], [-to[0], -to[1]], to, from];
    const corners = [p, q, q, p].map((c, k) => [c[0] + ways[k]![0] * r, c[1] + ways[k]![1] * r] as P2);
    piece(b, corners, ways, [true, false, true, false], thick, place, colour);
    if (!mitre(i)) dot(b, p, Math.atan2(left[1], left[0]), r, sides, thick, place, colour);
  }
  if (!closed) {
    const d = way(count - 1);
    dot(b, at(count), Math.atan2(d[0], -d[1]), r, sides, thick, place, colour);
  }
}

/** How text is laid out in `w` by `h`: one unit of the typeface, and where the first cell's left edge and top are. */
export function layout(w: number, h: number, pictures: string[][]): { unit: number; left: number; top: number; cols: number; rows: number } {
  const cols = Math.max(1, ...pictures.flatMap((lines) => lines.map((l) => l.length)));
  const rows = Math.max(1, ...pictures.map((lines) => lines.length));
  const unit = Math.min(w / (cols * ADVANCE), h / (rows * PITCH));
  return { unit, left: (-cols * ADVANCE * unit) / 2, top: (rows * PITCH * unit) / 2, cols, rows };
}

const inked = (lines: string[]): number => lines.join("").replace(/ /g, "").length;

/**
 * Rows of characters as card. `lines` is the picture to draw, of the several `says` may have: every one is laid
 * out on the same cells, so nothing jumps between them.
 */
export function letters(b: Build, size: readonly [number, number], says: ShapeSays, lines: string[], thick: number, colour: string, place: Place): void {
  const pictures = [says.rows ?? [], ...(says.frames ?? []), lines];
  const { unit, left, top } = layout(size[0], size[1], pictures);
  const fine = Math.max(...pictures.map(inked)) <= FEW;
  const r = NIB * (says.bold ?? 1) * unit;
  const inks = new Map<string, Colour>();
  const ink = (key: string | undefined): Colour | null => {
    if (!key || key === " " || !says.inks?.[key]) return null;
    let c = inks.get(key);
    if (!c) inks.set(key, (c = rgb(says.inks[key]!)));
    return c;
  };
  const own = rgb(colour);
  lines.forEach((line, row) => {
    for (let col = 0; col < line.length; col++) {
      const ch = line[col]!;
      if (ch === " ") continue;
      const c = ink(says.tints?.[row]?.[col]) ?? ink(ch) ?? own;
      const x = left + (col * ADVANCE - CELL.left) * unit;
      const y = top - (row + 1) * PITCH * unit - CELL.foot * unit;
      for (const points of glyph(ch, fine)) stroke(b, points.map(([px, py]) => [x + px * unit, y + py * unit] as P2), r, fine ? 12 : 8, thick, place, c);
    }
  });
}
