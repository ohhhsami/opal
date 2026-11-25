import type { Shape, V3 } from "./sdf.ts";

export type Surface = { positions: Float32Array; normals: Float32Array; indices: Uint32Array };

/**
 * Turns a distance field into a smooth mesh (surface nets): one vertex per cell the surface crosses, pulled
 * onto the surface, with normals taken from the field itself so the shading has no facets.
 */
export function surface(dist: Shape, min: V3, max: V3, cell: number): Surface {
  const nx = Math.ceil((max[0] - min[0]) / cell) + 1;
  const ny = Math.ceil((max[1] - min[1]) / cell) + 1;
  const nz = Math.ceil((max[2] - min[2]) / cell) + 1;
  const at = (i: number, j: number, k: number) => i + nx * (j + ny * k);
  const value = new Float32Array(nx * ny * nz);
  // Only cells near the surface need the field. Blocks whose centre is far from it take its value as is,
  // which lets the grid be fine without costing a full fine pass.
  const B = 4;
  const reach = B * cell * 1.5;
  for (let bk = 0; bk < nz; bk += B) for (let bj = 0; bj < ny; bj += B) for (let bi = 0; bi < nx; bi += B) {
    const centre = dist(min[0] + (bi + B / 2) * cell, min[1] + (bj + B / 2) * cell, min[2] + (bk + B / 2) * cell);
    const far = Math.abs(centre) > reach;
    for (let k = bk; k < Math.min(nz, bk + B + 1); k++) for (let j = bj; j < Math.min(ny, bj + B + 1); j++) for (let i = bi; i < Math.min(nx, bi + B + 1); i++) {
      value[at(i, j, k)] = far ? centre : dist(min[0] + i * cell, min[1] + j * cell, min[2] + k * cell);
    }
  }

  const vertexOf = new Int32Array(nx * ny * nz).fill(-1);
  const pos: number[] = [];
  const nor: number[] = [];
  const e = cell * 0.5;
  const grad = (x: number, y: number, z: number): [number, number, number] => {
    // Four samples on a tetrahedron: as smooth as six on the axes, for two thirds of the cost.
    const a = dist(x + e, y - e, z - e);
    const b = dist(x - e, y - e, z + e);
    const c = dist(x - e, y + e, z - e);
    const d = dist(x + e, y + e, z + e);
    const gx = a - b - c + d;
    const gy = -a - b + c + d;
    const gz = -a + b - c + d;
    const l = Math.hypot(gx, gy, gz) || 1;
    return [gx / l, gy / l, gz / l];
  };
  const corner = [[0, 0, 0], [1, 0, 0], [0, 1, 0], [1, 1, 0], [0, 0, 1], [1, 0, 1], [0, 1, 1], [1, 1, 1]] as const;
  const edges = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]] as const;
  const v = new Float32Array(8);

  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    let inside = 0;
    for (let c = 0; c < 8; c++) {
      v[c] = value[at(i + corner[c]![0], j + corner[c]![1], k + corner[c]![2])]!;
      if (v[c]! < 0) inside++;
    }
    if (inside === 0 || inside === 8) continue;
    let sx = 0;
    let sy = 0;
    let sz = 0;
    let n = 0;
    for (const [a, b] of edges) {
      const va = v[a]!;
      const vb = v[b]!;
      if (va < 0 === vb < 0) continue;
      const t = va / (va - vb);
      sx += corner[a]![0] + (corner[b]![0] - corner[a]![0]) * t;
      sy += corner[a]![1] + (corner[b]![1] - corner[a]![1]) * t;
      sz += corner[a]![2] + (corner[b]![2] - corner[a]![2]) * t;
      n++;
    }
    let x = min[0] + (i + sx / n) * cell;
    let y = min[1] + (j + sy / n) * cell;
    let z = min[2] + (k + sz / n) * cell;
    // A step down the gradient puts the vertex on the true surface, which is what makes it read as smooth.
    let g = grad(x, y, z);
    for (let step = 0; step < 1; step++) {
      const d = Math.max(-cell, Math.min(cell, dist(x, y, z)));
      x -= g[0] * d;
      y -= g[1] * d;
      z -= g[2] * d;
      g = grad(x, y, z);
    }
    vertexOf[at(i, j, k)] = pos.length / 3;
    pos.push(x, y, z);
    nor.push(g[0], g[1], g[2]);
  }

  const idx: number[] = [];
  const quad = (a: number, b: number, c: number, d: number, flip: boolean) => {
    if (a < 0 || b < 0 || c < 0 || d < 0) return;
    if (flip) idx.push(a, c, b, a, d, c);
    else idx.push(a, b, c, a, c, d);
  };
  for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
    const here = value[at(i, j, k)]! < 0;
    if (here !== value[at(i + 1, j, k)]! < 0) quad(vertexOf[at(i, j - 1, k - 1)]!, vertexOf[at(i, j, k - 1)]!, vertexOf[at(i, j, k)]!, vertexOf[at(i, j - 1, k)]!, !here);
    if (here !== value[at(i, j + 1, k)]! < 0) quad(vertexOf[at(i - 1, j, k - 1)]!, vertexOf[at(i - 1, j, k)]!, vertexOf[at(i, j, k)]!, vertexOf[at(i, j, k - 1)]!, !here);
    if (here !== value[at(i, j, k + 1)]! < 0) quad(vertexOf[at(i - 1, j - 1, k)]!, vertexOf[at(i, j - 1, k)]!, vertexOf[at(i, j, k)]!, vertexOf[at(i - 1, j, k)]!, !here);
  }

  return { positions: new Float32Array(pos), normals: new Float32Array(nor), indices: new Uint32Array(idx) };
}

/** Where a ray travelling from `from` along `dir` first meets the surface, or null if it never does. */
export function meet(dist: Shape, from: V3, dir: V3, reach = 3): [number, number, number] | null {
  let t = 0;
  for (let i = 0; i < 96 && t < reach; i++) {
    const x = from[0] + dir[0] * t;
    const y = from[1] + dir[1] * t;
    const z = from[2] + dir[2] * t;
    const d = dist(x, y, z);
    if (d < 0.0008) return [x, y, z];
    t += d * 0.85;
  }
  return null;
}

/** The outward direction of the surface at a point. */
export function outward(dist: Shape, p: V3, e = 0.004): [number, number, number] {
  const gx = dist(p[0] + e, p[1], p[2]) - dist(p[0] - e, p[1], p[2]);
  const gy = dist(p[0], p[1] + e, p[2]) - dist(p[0], p[1] - e, p[2]);
  const gz = dist(p[0], p[1], p[2] + e) - dist(p[0], p[1], p[2] - e);
  const l = Math.hypot(gx, gy, gz) || 1;
  return [gx / l, gy / l, gz / l];
}
