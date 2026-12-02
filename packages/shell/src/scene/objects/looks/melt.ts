// Melting balls into one surface (plan/38-figure-look.md, blobs): each ball's pull falls to nothing a little way
// past its own edge, the pulls are added, and the surface is where they reach one ball's own pull at its edge, so a
// ball alone is exactly its size and two near ones run together. The surface is found cell by cell (marching cubes,
// with three's tables); each point gets its way out from the pulls themselves and the colour of the ball that pulls
// hardest there.
import { edgeTable, triTable } from "three/examples/jsm/objects/MarchingCubes.js";

export type Ball = { x: number; y: number; z: number; r: number; colour: readonly number[] };
/** Where a surface is written. `count` is how many points of it are in use. */
export type Surface = { position: Float32Array; normal: Float32Array; colour: Float32Array; count: number };

/** How far past its edge a ball still pulls, as a part of its size: from barely (melt 0) to far off (melt 1). */
export const reachOf = (melt: number): number => 1.25 + melt * 1.25;

// A cell's corners, and its edges as pairs of corners, in the order the tables are written for.
const CORNERS = [[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0], [0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]] as const;
const EDGES = [[0, 1], [1, 2], [2, 3], [3, 0], [4, 5], [5, 6], [6, 7], [7, 4], [0, 4], [1, 5], [2, 6], [3, 7]] as const;

/**
 * Writes the surface of the balls into `out`, at about `cells` cells across its longest side, and gives back how
 * many points it used. It stops when `out` is full.
 */
export function melt(balls: readonly Ball[], melting: number, cells: number, out: Surface): number {
  out.count = 0;
  if (!balls.length) return 0;
  const k = reachOf(melting);
  const edge = (1 - 1 / (k * k)) ** 3;
  const lo = [Infinity, Infinity, Infinity];
  const hi = [-Infinity, -Infinity, -Infinity];
  for (const b of balls) {
    const R = b.r * k;
    lo[0] = Math.min(lo[0]!, b.x - R); lo[1] = Math.min(lo[1]!, b.y - R); lo[2] = Math.min(lo[2]!, b.z - R);
    hi[0] = Math.max(hi[0]!, b.x + R); hi[1] = Math.max(hi[1]!, b.y + R); hi[2] = Math.max(hi[2]!, b.z + R);
  }
  const size = Math.max(hi[0]! - lo[0]!, hi[1]! - lo[1]!, hi[2]! - lo[2]!) / cells;
  // One cell of room on every side, so the surface always closes.
  for (let a = 0; a < 3; a++) lo[a]! -= size;
  const n = [0, 1, 2].map((a) => Math.min(cells * 2 + 3, Math.ceil((hi[a]! + size - lo[a]!) / size) + 1)) as [number, number, number];
  const [nx, ny, nz] = n;
  const field = new Float32Array(nx * ny * nz);
  for (const b of balls) {
    const R = b.r * k;
    const R2 = R * R;
    const from = [Math.max(0, Math.floor((b.x - R - lo[0]!) / size)), Math.max(0, Math.floor((b.y - R - lo[1]!) / size)), Math.max(0, Math.floor((b.z - R - lo[2]!) / size))];
    const to = [Math.min(nx - 1, Math.ceil((b.x + R - lo[0]!) / size)), Math.min(ny - 1, Math.ceil((b.y + R - lo[1]!) / size)), Math.min(nz - 1, Math.ceil((b.z + R - lo[2]!) / size))];
    for (let z = from[2]!; z <= to[2]!; z++) {
      const dz = lo[2]! + z * size - b.z;
      for (let y = from[1]!; y <= to[1]!; y++) {
        const dy = lo[1]! + y * size - b.y;
        for (let x = from[0]!; x <= to[0]!; x++) {
          const dx = lo[0]! + x * size - b.x;
          const s = (dx * dx + dy * dy + dz * dz) / R2;
          if (s < 1) field[x + nx * (y + ny * z)]! += (1 - s) ** 3;
        }
      }
    }
  }
  const most = out.position.length / 3;
  const at = [0, 0, 0];
  const way = [0, 0, 0];
  const points: number[][] = Array.from({ length: 12 }, () => [0, 0, 0]);
  const values = new Float32Array(8);
  /** The way out of the surface at a point, and which ball pulls hardest there. */
  const look = (p: number[]): number => {
    way[0] = 0; way[1] = 0; way[2] = 0;
    let best = -1;
    let hardest = 0;
    for (let i = 0; i < balls.length; i++) {
      const b = balls[i]!;
      const R2 = (b.r * k) ** 2;
      const dx = p[0]! - b.x, dy = p[1]! - b.y, dz = p[2]! - b.z;
      const s = (dx * dx + dy * dy + dz * dz) / R2;
      if (s >= 1) continue;
      const pull = (1 - s) ** 3;
      if (pull * b.r > hardest) { hardest = pull * b.r; best = i; }
      const g = (6 * (1 - s) ** 2) / R2;
      way[0] += g * dx; way[1] += g * dy; way[2] += g * dz;
    }
    const l = Math.hypot(way[0]!, way[1]!, way[2]!) || 1;
    way[0]! /= l; way[1]! /= l; way[2]! /= l;
    return Math.max(best, 0);
  };
  const put = (p: number[]) => {
    const i = out.count;
    const owner = look(p);
    out.position.set(p, i * 3);
    out.normal.set(way, i * 3);
    out.colour.set(balls[owner]!.colour, i * 3);
    out.count += 1;
  };
  for (let z = 0; z < nz - 1; z++) {
    for (let y = 0; y < ny - 1; y++) {
      for (let x = 0; x < nx - 1; x++) {
        let index = 0;
        for (let c = 0; c < 8; c++) {
          const [cx, cy, cz] = CORNERS[c]!;
          const v = field[x + cx + nx * (y + cy + ny * (z + cz))]!;
          values[c] = v;
          if (v < edge) index |= 1 << c;
        }
        const edges = edgeTable[index]!;
        if (!edges) continue;
        for (let e = 0; e < 12; e++) {
          if (!(edges & (1 << e))) continue;
          const [a, b] = EDGES[e]!;
          const va = values[a]!, vb = values[b]!;
          const t = vb === va ? 0.5 : (edge - va) / (vb - va);
          const ca = CORNERS[a]!, cb = CORNERS[b]!;
          const p = points[e]!;
          for (let d = 0; d < 3; d++) p[d] = lo[d]! + ([x, y, z][d]! + ca[d]! + (cb[d]! - ca[d]!) * t) * size;
        }
        for (let i = index * 16; triTable[i] !== -1; i += 3) {
          if (out.count + 3 > most) return out.count;
          const p0 = points[triTable[i]!]!, p1 = points[triTable[i + 1]!]!, p2 = points[triTable[i + 2]!]!;
          // Turned to face out, whichever way the tables wind it.
          const ux = p1[0]! - p0[0]!, uy = p1[1]! - p0[1]!, uz = p1[2]! - p0[2]!;
          const vx = p2[0]! - p0[0]!, vy = p2[1]! - p0[1]!, vz = p2[2]! - p0[2]!;
          for (let d = 0; d < 3; d++) at[d] = (p0[d]! + p1[d]! + p2[d]!) / 3;
          look(at);
          const facing = (uy * vz - uz * vy) * way[0]! + (uz * vx - ux * vz) * way[1]! + (ux * vy - uy * vx) * way[2]!;
          put(p0);
          if (facing >= 0) { put(p1); put(p2); } else { put(p2); put(p1); }
        }
      }
    }
  }
  return out.count;
}
