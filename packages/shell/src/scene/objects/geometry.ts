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

/**
 * Half an egg's shell, broken along a zigzag round its middle: the base, or the cap. It is the same egg as
 * `eggGeometry`, so the two halves together are the whole egg the moment before it hatches.
 */
function shellHalf(top: boolean): BufferGeometry {
  const around = 54;
  const up = 16;
  const crack = (a: number) => 0.58 + 0.07 * (Math.abs(((a / (Math.PI * 2)) * 9) % 1 - 0.5) * 4 - 1);
  const pos: number[] = [];
  const index: number[] = [];
  for (let j = 0; j <= up; j++) {
    for (let i = 0; i <= around; i++) {
      const a = (i / around) * Math.PI * 2;
      const c = crack(a);
      const v = top ? c + (1 - c) * (j / up) : c * (j / up);
      const t = Math.acos(1 - 2 * v);
      const r = Math.max(0.0001, Math.sin(t) * (1 + 0.2 * Math.cos(t)) * 0.37);
      pos.push(Math.cos(a) * r, v, -Math.sin(a) * r);
    }
  }
  for (let j = 0; j < up; j++) {
    for (let i = 0; i < around; i++) {
      const a = j * (around + 1) + i;
      const b = a + around + 1;
      index.push(a, a + 1, b, b, a + 1, b + 1);
    }
  }
  const g = new Geometry();
  g.setAttribute("position", new Float32BufferAttribute(pos, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

/** Built once and shared. */
export const GEO = {
  egg: eggGeometry(),
  // Revolved around vertical so the arrow keeps its silhouette as a helper turns.
  growthArrow: new LatheGeometry([
    new Vector2(0, -0.084), new Vector2(0.023, -0.084),
    new Vector2(0.027, -0.080), new Vector2(0.027, -0.003),
    new Vector2(0.059, -0.003), new Vector2(0.062, 0.001),
    new Vector2(0.004, 0.082), new Vector2(0, 0.084),
  ], 32),
  shellBase: shellHalf(false),
  shellCap: shellHalf(true),
  tile: tileGeometry(),
  sphere: new SphereGeometry(1, 32, 20),
  bowl: new SphereGeometry(1, 32, 14, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2),
  ring: new TorusGeometry(1, 0.035, 10, 64),
  band: new TorusGeometry(1, 0.13, 12, 48),
  /** Half a ring, arching upward: a closed happy eye, or turned over, a smile. */
  arc: new TorusGeometry(1, 0.26, 8, 20, Math.PI),
  floor: new PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
};

export const TILE_FRONT = 0.19 / 2;
