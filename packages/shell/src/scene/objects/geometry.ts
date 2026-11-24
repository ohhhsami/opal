import { ExtrudeGeometry, LatheGeometry, PlaneGeometry, Shape, SphereGeometry, TorusGeometry, Vector2 } from "three/webgpu";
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
  floor: new PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
};

export const TILE_FRONT = 0.1 / 2 + 0.045;
