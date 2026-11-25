import { BufferGeometry as Geometry, ExtrudeGeometry, Float32BufferAttribute, LatheGeometry, PlaneGeometry, Shape, SphereGeometry, TorusGeometry, Vector2 } from "three/webgpu";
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

/** A soft rounded tile, centred, facing +z. */
function tileGeometry(size = 0.64, radius = 0.17, depth = 0.1, bevel = 0.045): BufferGeometry {
  const h = size / 2 - bevel;
  const r = radius - bevel;
  const s = new Shape();
  s.moveTo(-h + r, -h);
  s.lineTo(h - r, -h);
  s.quadraticCurveTo(h, -h, h, -h + r);
  s.lineTo(h, h - r);
  s.quadraticCurveTo(h, h, h - r, h);
  s.lineTo(-h + r, h);
  s.quadraticCurveTo(-h, h, -h, h - r);
  s.lineTo(-h, -h + r);
  s.quadraticCurveTo(-h, -h, -h + r, -h);
  const g = new ExtrudeGeometry(s, { depth, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 6, curveSegments: 10 });
  g.translate(0, 0, -depth / 2);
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

export const TILE_FRONT = 0.1 / 2 + 0.045;
