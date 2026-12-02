// A bean bag's shape: a soft sack of six panels, slumped wide on the floor, its back stood up higher than its front
// and a dent in it where one sits. It faces +z and stands on y = 0. Its uv runs once round it and from base to top,
// which is what its cloth draws the seams from.
import { BufferGeometry, Float32BufferAttribute } from "three/webgpu";
import { BAG } from "../../life/areas.ts";

/** How many panels of cloth it is sewn from, and where up the sack they end at the round patch on top. */
export const PANELS = 6;
export const PATCH = 0.86;

/** The sack's outline from the middle of its base, out round its belly and up to the middle of its top: [how far out, how high]. */
const PROFILE: [number, number][] = [[0, 0], [0.6, 0], [0.9, 0.03], [1, 0.13], [0.98, 0.28], [0.9, 0.46], [0.76, 0.64], [0.56, 0.8], [0.3, 0.9], [0, 0.93]];
const R = BAG.r * 1.04;
const H = 0.45;

/** A point on the outline, `t` from 0 at the base to 1 at the top, rounded through its points. */
function outline(t: number): [number, number] {
  const u = Math.min(0.9999, Math.max(0, t)) * (PROFILE.length - 1);
  const i = Math.floor(u);
  const f = u - i;
  const at = (k: number) => PROFILE[Math.min(PROFILE.length - 1, Math.max(0, k))]!;
  const spline = (a: number, b: number, c: number, d: number) => 0.5 * (2 * b + (c - a) * f + (2 * a - 5 * b + 4 * c - d) * f * f + (3 * b - a - 3 * c + d) * f * f * f);
  return [0, 1].map((k) => spline(at(i - 1)[k]!, at(i)[k]!, at(i + 1)[k]!, at(i + 2)[k]!)) as [number, number];
}

/** The point of the sack `u` of the way round it (0 at its front) and `v` of the way up its outline. */
export function sackPoint(u: number, v: number): [number, number, number] {
  const a = u * Math.PI * 2;
  const [out, high] = outline(v);
  // Each panel pillows out between its seams, and the whole sags wider and less evenly where it meets the floor.
  const pillow = 0.045 * Math.abs(Math.sin((PANELS / 2) * a)) ** 0.8 * Math.max(0, Math.sin(Math.min(1, Math.max(0, high) * 1.4) * Math.PI)) ** 0.5;
  const lumps = 1 + pillow + 0.03 * Math.sin(2 * a + 1.2) * (1 - high) + 0.02 * Math.sin(5 * a + 2.1);
  const x = Math.sin(a) * out * lumps * R;
  // The top slumps toward the back, so the back stands up and the front lies low: something to lean on.
  const z = Math.cos(a) * out * lumps * R * 0.97 - 0.13 * high * high * R * 2;
  const front = Math.max(0, z + 0.02) / R;
  let y = high * H * (1 - 0.34 * Math.min(1, front) * high);
  // The dent, a little forward of the middle.
  y -= 0.3 * Math.exp(-(x * x + (z - 0.05) ** 2) / 0.02) * high * high;
  return [x, Math.max(0, y), z];
}

export function bagGeometry(): BufferGeometry {
  const around = 96;
  const up = 34;
  const pos: number[] = [];
  const uvs: number[] = [];
  const index: number[] = [];
  for (let j = 0; j <= up; j++) for (let i = 0; i <= around; i++) {
    pos.push(...sackPoint(i / around, j / up));
    uvs.push(i / around, j / up);
  }
  for (let j = 0; j < up; j++) for (let i = 0; i < around; i++) {
    const a = j * (around + 1) + i;
    const b = a + around + 1;
    index.push(a, a + 1, b, b, a + 1, b + 1);
  }
  const g = new BufferGeometry();
  g.setAttribute("position", new Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new Float32BufferAttribute(uvs, 2));
  g.setIndex(index);
  g.computeVertexNormals();
  // Where the sheet closes on itself the two edges share a normal, so no line shows there.
  const n = g.getAttribute("normal");
  for (let j = 0; j <= up; j++) {
    const a = j * (around + 1);
    const b = a + around;
    const x = n.getX(a) + n.getX(b), y = n.getY(a) + n.getY(b), z = n.getZ(a) + n.getZ(b);
    const l = Math.hypot(x, y, z) || 1;
    n.setXYZ(a, x / l, y / l, z / l);
    n.setXYZ(b, x / l, y / l, z / l);
  }
  return g;
}

/** How high the bottom of the dent is: where one sits. */
export const SEAT = Math.min(...Array.from({ length: 31 }, (_, k) => sackPoint(0, 0.7 + k * 0.01)[1]));
