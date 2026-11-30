// A rounded rectangle, and a soft block made from one: the room's chunky toy look, shared by the TV and the booth.
import { ExtrudeGeometry, Shape } from "three/webgpu";

export function outline(w: number, h: number, r: number): Shape {
  const s = new Shape();
  const x = w / 2, y = h / 2;
  s.moveTo(-x + r, -y);
  s.lineTo(x - r, -y);
  s.quadraticCurveTo(x, -y, x, -y + r);
  s.lineTo(x, y - r);
  s.quadraticCurveTo(x, y, x - r, y);
  s.lineTo(-x + r, y);
  s.quadraticCurveTo(-x, y, -x, y - r);
  s.lineTo(-x, -y + r);
  s.quadraticCurveTo(-x, -y, -x + r, -y);
  return s;
}

/** A soft rounded block: `bevel` is how round its edges are, so it reads as a solid thing from the front. */
export function rounded(w: number, h: number, r: number, depth: number, bevel = 0.014): ExtrudeGeometry {
  return new ExtrudeGeometry(outline(w - bevel * 2, h - bevel * 2, Math.max(0.005, r - bevel)), { depth, bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 6, curveSegments: 10 }).translate(0, 0, -depth / 2);
}

