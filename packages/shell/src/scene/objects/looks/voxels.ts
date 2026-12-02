// A picture in cubes (plan/38-figure-look.md): slices of rows from front to back, each character a cube of its
// colour. Only the faces with nothing beside them are built, and every corner's way out points to the empty space
// round it, so the line runs round the whole figure of blocks and not round each block.
import type { ShapeSays } from "@egg/schema";
import { point, rgb } from "./build.ts";
import type { Build, Place } from "./build.ts";

type V3 = [number, number, number];

/** Each face: its way out, and two directions along it whose cross is that way. */
const FACES: { n: V3; u: V3; v: V3 }[] = [
  { n: [1, 0, 0], u: [0, 1, 0], v: [0, 0, 1] },
  { n: [-1, 0, 0], u: [0, 0, 1], v: [0, 1, 0] },
  { n: [0, 1, 0], u: [0, 0, 1], v: [1, 0, 0] },
  { n: [0, -1, 0], u: [1, 0, 0], v: [0, 0, 1] },
  { n: [0, 0, 1], u: [1, 0, 0], v: [0, 1, 0] },
  { n: [0, 0, -1], u: [0, 1, 0], v: [1, 0, 0] },
];

/** The cubes of a picture `size` wide and tall, as deep as its slices make it, about the middle of the part. */
export function cubes(b: Build, size: readonly [number, number], says: ShapeSays, colour: string, place: Place): void {
  const layers = says.layers?.length ? says.layers : [["x"]];
  const rows = Math.max(1, ...layers.map((l) => l.length));
  const cols = Math.max(1, ...layers.flatMap((l) => l.map((r) => r.length)));
  const cell = Math.min(size[0] / cols, size[1] / rows);
  const [left, top, front] = [(-cols * cell) / 2, (rows * cell) / 2, (layers.length * cell) / 2];
  const at = (c: number, r: number, l: number): string | null => {
    const ch = layers[l]?.[r]?.[c];
    return ch === undefined || ch === "." || ch === " " ? null : ch;
  };
  const inks = new Map<string, [number, number, number]>();
  const ink = (ch: string) => {
    let c = inks.get(ch);
    if (!c) inks.set(ch, (c = rgb(says.inks?.[ch] ?? colour)));
    return c;
  };
  /** The way out of the corner of cell (c, r, l) on the side (sx, sy, sz): toward the empty cells round it. */
  const way = (c: number, r: number, l: number, sx: number, sy: number, sz: number): V3 => {
    const [gx, gy, gz] = [c + (sx > 0 ? 1 : 0), r + (sy > 0 ? 0 : 1), l + (sz > 0 ? 0 : 1)];
    const out: V3 = [0, 0, 0];
    for (const cc of [gx - 1, gx]) for (const rr of [gy - 1, gy]) for (const ll of [gz - 1, gz]) {
      if (at(cc, rr, ll) !== null) continue;
      out[0] += cc === gx ? 1 : -1;
      out[1] += rr === gy ? -1 : 1;
      out[2] += ll === gz ? -1 : 1;
    }
    // Cubes meeting only at an edge or a corner leave no way out by the count: each takes its own, away from itself.
    if (out.every((v) => v === 0)) return [Math.sign(sx), Math.sign(sy), Math.sign(sz)];
    return out.map(Math.sign) as V3;
  };
  for (let l = 0; l < layers.length; l++) for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const ch = at(c, r, l);
    if (ch === null) continue;
    const colourOf = ink(ch);
    const mid: V3 = [left + (c + 0.5) * cell, top - (r + 0.5) * cell, front - (l + 0.5) * cell];
    for (const f of FACES) {
      // Nothing is built against a neighbour.
      if (at(c + f.n[0], r - f.n[1], l - f.n[2]) !== null) continue;
      const corners = ([[-1, -1], [1, -1], [1, 1], [-1, 1]] as const).map(([a, e]) => {
        const s: V3 = [f.n[0] + f.u[0] * a + f.v[0] * e, f.n[1] + f.u[1] * a + f.v[1] * e, f.n[2] + f.u[2] * a + f.v[2] * e];
        const p: V3 = [mid[0] + (s[0] * cell) / 2, mid[1] + (s[1] * cell) / 2, mid[2] + (s[2] * cell) / 2];
        return point(b, [p[0], p[1]], p[2], place, colourOf, way(c, r, l, s[0], s[1], s[2]));
      });
      b.index.push(corners[0]!, corners[1]!, corners[2]!, corners[0]!, corners[2]!, corners[3]!);
    }
  }
}
