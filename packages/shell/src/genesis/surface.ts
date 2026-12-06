// A skin for a shape that is only known as "how far is this point from it" (plan/48-onboarding.md). The space
// is cut into small cells; each cell the surface passes through gets one corner of the skin, placed where the
// surface crosses the cell's edges, and neighbouring corners are joined. Made a layer at a time, so that a
// frame never waits on the whole of it.
export type Skin = { position: Float32Array; normal: Float32Array; index: Uint32Array };
type V = readonly [number, number, number];

/** The twelve edges of a cell, as pairs of its corners. A corner's number is x + 2y + 4z. */
const EDGES = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]] as const;

/**
 * The skin of `field` (negative inside) in the box that starts at `lo` and is `cells` cells of side `cell`.
 * Yields after every layer; its last value is the skin. Triangles face outwards.
 */
export function* skinOf(field: (x: number, y: number, z: number) => number, lo: V, cells: V, cell: number): Generator<undefined, Skin, undefined> {
  const [nx, ny, nz] = cells;
  const sx = nx + 1, sy = ny + 1;
  let below = new Float32Array(sx * sy), above = new Float32Array(sx * sy);
  let before = new Int32Array(nx * ny).fill(-1), here = new Int32Array(nx * ny).fill(-1);
  const position: number[] = [], normal: number[] = [], index: number[] = [];
  const v = new Float32Array(8);
  const fill = (into: Float32Array, k: number): void => {
    const z = lo[2] + k * cell;
    let o = 0;
    for (let j = 0; j < sy; j++) for (let i = 0; i < sx; i++) into[o++] = field(lo[0] + i * cell, lo[1] + j * cell, z);
  };
  const quad = (a: number, b: number, c: number, d: number, out: boolean): void => {
    if (out) index.push(a, b, c, a, c, d);
    else index.push(a, c, b, a, d, c);
  };

  fill(below, 0);
  for (let k = 0; k < nz; k++) {
    fill(above, k + 1);
    here.fill(-1);
    for (let j = 0; j < ny; j++) {
      for (let i = 0; i < nx; i++) {
        const o = j * sx + i;
        v[0] = below[o]!; v[1] = below[o + 1]!; v[2] = below[o + sx]!; v[3] = below[o + sx + 1]!;
        v[4] = above[o]!; v[5] = above[o + 1]!; v[6] = above[o + sx]!; v[7] = above[o + sx + 1]!;
        let inside = 0;
        for (let c = 0; c < 8; c++) if (v[c]! < 0) inside++;
        if (inside === 0 || inside === 8) continue;

        let ex = 0, ey = 0, ez = 0, crossings = 0;
        for (const [a, b] of EDGES) {
          const va = v[a]!, vb = v[b]!;
          if (va < 0 === vb < 0) continue;
          const t = va / (va - vb);
          ex += (a & 1) + t * ((b & 1) - (a & 1));
          ey += ((a >> 1) & 1) + t * (((b >> 1) & 1) - ((a >> 1) & 1));
          ez += (a >> 2) + t * ((b >> 2) - (a >> 2));
          crossings++;
        }
        const c = j * nx + i;
        here[c] = position.length / 3;
        position.push(lo[0] + (i + ex / crossings) * cell, lo[1] + (j + ey / crossings) * cell, lo[2] + (k + ez / crossings) * cell);
        const gx = v[1]! + v[3]! + v[5]! + v[7]! - v[0]! - v[2]! - v[4]! - v[6]!;
        const gy = v[2]! + v[3]! + v[6]! + v[7]! - v[0]! - v[1]! - v[4]! - v[5]!;
        const gz = v[4]! + v[5]! + v[6]! + v[7]! - v[0]! - v[1]! - v[2]! - v[3]!;
        const g = Math.hypot(gx, gy, gz) || 1;
        normal.push(gx / g, gy / g, gz / g);

        // Each edge the surface crosses is shared by four cells: join their corners.
        const in0 = v[0]! < 0;
        if (j > 0 && k > 0 && in0 !== v[1]! < 0) quad(here[c]!, here[c - nx]!, before[c - nx]!, before[c]!, in0);
        if (i > 0 && k > 0 && in0 !== v[2]! < 0) quad(here[c]!, before[c]!, before[c - 1]!, here[c - 1]!, in0);
        if (i > 0 && j > 0 && in0 !== v[4]! < 0) quad(here[c]!, here[c - 1]!, here[c - nx - 1]!, here[c - nx]!, in0);
      }
    }
    [below, above] = [above, below];
    [before, here] = [here, before];
    yield;
  }
  return { position: new Float32Array(position), normal: new Float32Array(normal), index: new Uint32Array(index) };
}
