// A flat part as something to draw (plan/38-figure-look.md): its shape cut from card of some thickness, the marks
// drawn on its face, and the copies that trail behind it, all one mesh. Each point knows its colour, the way out
// for the line, and which copy it belongs to.
import { ShapeUtils, Sphere, Vector2, Vector3 } from "three/webgpu";
import type { BufferGeometry } from "three/webgpu";
import type { FlatMark, FlatPart, FlatShape, ShapeSays } from "@egg/schema";
import { building, geometryOf, point, rgb } from "./build.ts";
import type { Build, Place } from "./build.ts";
import { cutOf, gridOf, waysOut } from "./shapes.ts";
import type { P2 } from "./shapes.ts";
import { pictures, rise, scribbled } from "./scribble.ts";
import { letters } from "./text.ts";
import { cubes } from "./voxels.ts";

/** How far a mark stands off the face it is drawn on, and each mark off the one under it. */
const LIFT = 0.003;

/** A shape as card: a face, a back, and an edge between them. With no thickness it is a face alone: a mark. */
export function slab(b: Build, shape: FlatShape, size: readonly [number, number], says: ShapeSays, thick: number, colour: string, place: Place): void {
  if (shape === "voxels") return cubes(b, size, says, colour, place);
  if (shape === "text") {
    const pictures = [says.rows ?? ["?"], ...(says.frames ?? [])];
    pictures.forEach((lines, frame) => letters(b, size, says, lines, thick, colour, pictures.length > 1 ? { ...place, frame } : place));
    return;
  }
  if (shape === "scribble") {
    const n = pictures(says);
    for (let frame = 0; frame < n; frame++) scribbled(b, size, says, frame, thick, colour, n > 1 ? { ...place, frame } : place);
    return;
  }
  if (shape === "pixels") {
    // Each picture of several is drawn in its place, and only the one shown now is seen (`motion.ts`).
    if (!says.frames?.length) return squares(b, size, says, thick, colour, place);
    [says.rows ?? [], ...says.frames].forEach((rows, frame) => squares(b, size, { ...says, rows }, thick, colour, { ...place, frame }));
    return;
  }
  const cut = cutOf(shape, size[0], size[1], says);
  const rings = [cut.outer, ...cut.holes];
  const outs = rings.map(waysOut);
  const all = rings.flat();
  // Every face anticlockwise as seen from the front, whichever way the cutting left it.
  const faces = ShapeUtils.triangulateShape(cut.outer.map((p) => new Vector2(...p)), cut.holes.map((h) => h.map((p) => new Vector2(...p)))).map((f) => {
    const [p, q, r] = [all[f[0]!]!, all[f[1]!]!, all[f[2]!]!];
    return (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]) < 0 ? [f[0]!, f[2]!, f[1]!] : f;
  });
  const c = rgb(colour);
  const marked = thick <= 0;
  const ways = outs.flat();
  const front = all.map((p, i) => point(b, p, thick / 2, place, c, marked ? null : ways[i]!));
  for (const f of faces) b.index.push(front[f[0]!]!, front[f[1]!]!, front[f[2]!]!);
  if (marked) return;
  const back = all.map((p, i) => point(b, p, -thick / 2, place, c, ways[i]!));
  for (const f of faces) b.index.push(back[f[0]!]!, back[f[2]!]!, back[f[1]!]!);
  let first = 0;
  for (const ring of rings) {
    for (let i = 0; i < ring.length; i++) {
      const [a, n] = [first + i, first + ((i + 1) % ring.length)];
      b.index.push(front[a]!, back[a]!, back[n]!, front[a]!, back[n]!, front[n]!);
    }
    first += ring.length;
  }
}

/** A picture in squares, as card: each square its own colour, and an edge wherever the picture ends. */
function squares(b: Build, size: readonly [number, number], says: ShapeSays, thick: number, colour: string, place: Place): void {
  const grid = gridOf(size[0], size[1], says);
  const inks = new Map<string, [number, number, number]>();
  const ink = (ch: string) => {
    let c = inks.get(ch);
    if (!c) inks.set(ch, (c = rgb(says.inks?.[ch] ?? colour)));
    return c;
  };
  const filled = (col: number, row: number) => grid.at(col, row) !== null;
  const [left, top] = [(-grid.cols * grid.cell) / 2, (grid.rows * grid.cell) / 2];
  const marked = thick <= 0;
  for (let row = 0; row < grid.rows; row++) for (let col = 0; col < grid.cols; col++) {
    const ch = grid.at(col, row);
    if (ch === null) continue;
    const c = ink(ch);
    // The four corners, anticlockwise from the bottom left. The way out at a corner is away from the squares round it.
    const corners: [number, number][] = [[0, 1], [1, 1], [1, 0], [0, 0]];
    const way = (cx: number, cy: number): P2 | null => {
      if (marked) return null;
      const [gx, gy] = [col + cx, row + cy];
      // The four squares that meet at this corner: left and right of it, above and below.
      const full = (dx: number, dy: number) => (filled(gx + dx, gy + dy) ? 1 : 0);
      const x = full(-1, -1) + full(-1, 0) - full(0, -1) - full(0, 0);
      const y = full(-1, 0) + full(0, 0) - full(-1, -1) - full(0, -1);
      // Two squares meeting only at this corner leave no way out by the count: each takes its own, away from itself.
      if (x === 0 && y === 0) return [cx * 2 - 1, 1 - cy * 2];
      return [Math.sign(x), Math.sign(y)];
    };
    const at = corners.map(([cx, cy]) => [left + (col + cx) * grid.cell, top - (row + cy) * grid.cell] as P2);
    const ways = corners.map(([cx, cy]) => way(cx, cy));
    const front = at.map((p, i) => point(b, p, thick / 2, place, c, ways[i]!));
    b.index.push(front[0]!, front[1]!, front[2]!, front[0]!, front[2]!, front[3]!);
    if (marked) continue;
    const back = at.map((p, i) => point(b, p, -thick / 2, place, c, ways[i]!));
    b.index.push(back[0]!, back[2]!, back[1]!, back[0]!, back[3]!, back[2]!);
    // An edge on each side where no square follows: below, right, above, left.
    const open = [!filled(col, row + 1), !filled(col + 1, row), !filled(col, row - 1), !filled(col - 1, row)];
    open.forEach((is, i) => {
      if (!is) return;
      const [a, n] = [i, (i + 1) % 4];
      b.index.push(front[a]!, back[a]!, back[n]!, front[a]!, back[n]!, front[n]!);
    });
  }
}

export const said = (m: ShapeSays): ShapeSays => ({ round: m.round, hole: m.hole, sweep: m.sweep, points: m.points, path: m.path, rows: m.rows, inks: m.inks, frames: m.frames, layers: m.layers, tints: m.tints, bold: m.bold, scribble: m.scribble, laps: m.laps, pens: m.pens, wild: m.wild, seed: m.seed, boil: m.boil, roll: m.roll });

/**
 * The whole of one flat part. `step` is where each copy of a trail goes, in the part's own plane. The middle of
 * the part is the middle of the mesh, which is what it turns about and faces the viewer about.
 */
export function cardOf(part: FlatPart, step: Vector3): BufferGeometry {
  const b = building();
  if (part.shape === "text" || part.shape === "scribble") b.penAcross = [];
  const copies = part.trail?.count ?? 0;
  // Text or a scribble with no line that always faces whoever looks is seen from the front alone: its face is all that is built.
  const thick = (part.shape === "text" || part.shape === "scribble") && !part.line && (part.facing === "viewer" || part.facing === "upright") ? 0 : part.thick;
  for (let k = copies; k >= 0; k--) {
    const scale = (part.trail?.shrink ?? 1) ** k;
    slab(b, part.shape, part.size, said(part), thick, part.color, { x: step.x * k, y: step.y * k, z: step.z * k, turn: 0, scale, copy: k });
  }
  part.marks.forEach((m: FlatMark, i) => {
    // A mark is one picture, whatever it is: only the part itself shows several in turn.
    slab(b, m.shape, m.size, { ...said(m), boil: 1 }, 0, m.color, { mark: true, x: m.pos[0], y: m.pos[1], z: part.thick / 2 + rise(part) + LIFT * (i + 1), turn: (m.turn * Math.PI) / 180, scale: 1, copy: 0 });
  });
  const g = geometryOf(b);
  // It may drift, and its copies with it: what must be in view for it to be drawn is that much wider.
  const reach = Math.hypot(...part.sway) + 0.05;
  const sphere = g.boundingSphere!;
  // One that tumbles turns about its own middle, which is where the mesh's nought is.
  g.boundingSphere = part.tumble ? new Sphere(new Vector3(), sphere.center.length() + sphere.radius + reach) : new Sphere(sphere.center, sphere.radius + reach);
  return g;
}
