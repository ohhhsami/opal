import { BufferGeometry as Geometry, Float32BufferAttribute, LatheGeometry, PlaneGeometry, SphereGeometry, TorusGeometry, Vector2 } from "three/webgpu";
import type { BufferGeometry } from "three/webgpu";

/** An egg of height 1 standing on y = 0: fuller at the base, narrower at the top. */
function eggGeometry(): BufferGeometry {
  const points: Vector2[] = [];
  const n = 48;
  for (let i = 0; i <= n; i++) {
    const t = (i / n) * Math.PI;
    const r = Math.sin(t) * (1 + 0.2 * Math.cos(t)) * 0.37;
    points.push(new Vector2(Math.max(r, 0.0001), (1 - Math.cos(t)) / 2));
  }
  return new LatheGeometry(points, 56);
}

/** Radius of the unit egg at height v (0 base, 1 top). */
const eggRadius = (v: number): number => {
  const t = Math.acos(1 - 2 * Math.min(1, Math.max(0, v)));
  return Math.sin(t) * (1 + 0.2 * Math.cos(t)) * 0.37;
};

/** A piece of the unit egg broken along a jagged line: the base a newly hatched one sits in, or the cap left on its head. */
function shellPiece(kind: "base" | "cap"): BufferGeometry {
  const seg = 56;
  const rows = 14;
  const teeth = 7;
  const pos: number[] = [];
  const idx: number[] = [];
  for (let i = 0; i <= seg; i++) {
    const a = (i / seg) * Math.PI * 2;
    const saw = Math.abs((((i / seg) * teeth) % 1) * 2 - 1) * 2 - 1;
    const rim = kind === "base" ? 0.5 + 0.065 * saw : 0.74 + 0.05 * saw;
    for (let j = 0; j <= rows; j++) {
      const v = kind === "base" ? (rim * j) / rows : rim + ((1 - rim) * j) / rows;
      const r = eggRadius(v);
      pos.push(Math.cos(a) * r, kind === "base" ? v : v - 0.74, Math.sin(a) * r);
    }
  }
  for (let i = 0; i < seg; i++) for (let j = 0; j < rows; j++) {
    const a = i * (rows + 1) + j;
    const b = a + rows + 1;
    idx.push(a, a + 1, b, b, a + 1, b + 1);
  }
  const g = new Geometry();
  g.setAttribute("position", new Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** A point on a superellipse |x|^n + |y|^n = 1, in the direction of angle a. */
function superellipse(a: number, n: number): [number, number] {
  const c = Math.cos(a), s = Math.sin(a);
  const k = (Math.abs(c) ** n + Math.abs(s) ** n) ** (-1 / n);
  return [c * k, s * k];
}

/**
 * A squircle tile, centred, facing +z. Its outline is a superellipse, so the curve of a corner never jumps, and
 * its edge is a second superellipse swept round that outline: one smooth surface from the face over the rim to
 * the back, with no flat bevel and no crease for the light to catch.
 */
function tileGeometry(size = 0.64, depth = 0.19, corner = 4.6, rim = 7): BufferGeometry {
  const around = 160;
  const across = 72;
  const pos: number[] = [];
  const idx: number[] = [];
  const half = size / 2;
  for (let j = 0; j <= across; j++) {
    // From the back's centre, over the rim, to the face's centre.
    const [r, z] = superellipse(-Math.PI / 2 + (Math.PI * j) / across, rim);
    for (let i = 0; i < around; i++) {
      const [x, y] = superellipse((Math.PI * 2 * i) / around, corner);
      pos.push(x * r * half, y * r * half, (z * depth) / 2);
    }
  }
  for (let j = 0; j < across; j++) for (let i = 0; i < around; i++) {
    const a = j * around + i;
    const b = j * around + ((i + 1) % around);
    idx.push(a, b, a + around, b, b + around, a + around);
  }
  const g = new Geometry();
  g.setAttribute("position", new Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** Built once and shared. */
export const GEO = {
  egg: eggGeometry(),
  tile: tileGeometry(),
  sphere: new SphereGeometry(1, 32, 20),
  bowl: new SphereGeometry(1, 32, 14, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2),
  ring: new TorusGeometry(1, 0.035, 10, 64),
  band: new TorusGeometry(1, 0.13, 12, 48),
  /** Half a ring, arching upward: a closed happy eye, or turned over, a smile. */
  arc: new TorusGeometry(1, 0.26, 8, 20, Math.PI),
  shellBase: shellPiece("base"),
  shellCap: shellPiece("cap"),
  floor: new PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
};

export const TILE_FRONT = 0.19 / 2;
