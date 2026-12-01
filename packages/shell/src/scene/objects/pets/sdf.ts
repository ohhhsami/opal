// A hatchling is sculpted, not assembled: soft solids that melt into each other, then colour painted on the surface.
// Everything here is plain numbers, so it runs and tests without a GPU.

export type V3 = readonly [number, number, number];
/** Signed distance to a surface: negative inside. */
export type Shape = (x: number, y: number, z: number) => number;

/** A solid: its shape, its colour, and how far it melts into what is already there. */
export type Part = { shape: Shape; color: string; k: number; mirror: boolean };
/** Colour laid on the surface without changing the form. `soft` is the width of its edge. */
export type Paint = { shape: Shape; color: string; soft: number; mirror: boolean };

function inverseRotation(tilt: V3): number[] {
  const [cx, cy, cz] = tilt.map(Math.cos) as [number, number, number];
  const [sx, sy, sz] = tilt.map(Math.sin) as [number, number, number];
  // R = Rz * Ry * Rx. Its transpose takes a world point back into the solid's own frame.
  return [cz * cy, sz * cy, -sy, cz * sy * sx - sz * cx, sz * sy * sx + cz * cx, cy * sx, cz * sy * cx + sz * sx, sz * sy * cx - cz * sx, cy * cx];
}

/** A ball, or an ellipsoid when given three radii, optionally tilted (radians about x, y, z). */
export function ball(c: V3, r: number | V3, tilt?: V3): Shape {
  const [rx, ry, rz] = typeof r === "number" ? [r, r, r] : r;
  const m = tilt ? inverseRotation(tilt) : null;
  const least = Math.min(rx, ry, rz);
  return (x, y, z) => {
    let px = x - c[0];
    let py = y - c[1];
    let pz = z - c[2];
    if (m) {
      const qx = m[0]! * px + m[1]! * py + m[2]! * pz;
      const qy = m[3]! * px + m[4]! * py + m[5]! * pz;
      pz = m[6]! * px + m[7]! * py + m[8]! * pz;
      px = qx;
      py = qy;
    }
    const ax = px / rx;
    const ay = py / ry;
    const az = pz / rz;
    const k0 = Math.hypot(ax, ay, az);
    const k1 = Math.hypot(ax / rx, ay / ry, az / rz);
    return k1 < 1e-9 ? -least : (k0 * (k0 - 1)) / k1;
  };
}

/** A rounded limb from a to b, with its own radius at each end. */
export function limb(a: V3, b: V3, r1: number, r2: number): Shape {
  const bx = b[0] - a[0];
  const by = b[1] - a[1];
  const bz = b[2] - a[2];
  const l2 = bx * bx + by * by + bz * bz;
  const rr = r1 - r2;
  const a2 = l2 - rr * rr;
  const il2 = 1 / l2;
  return (x, y, z) => {
    const px = x - a[0];
    const py = y - a[1];
    const pz = z - a[2];
    const yy = px * bx + py * by + pz * bz;
    const zz = yy - l2;
    const qx = px * l2 - bx * yy;
    const qy = py * l2 - by * yy;
    const qz = pz * l2 - bz * yy;
    const x2 = qx * qx + qy * qy + qz * qz;
    const y2 = yy * yy * l2;
    const z2 = zz * zz * l2;
    const k = Math.sign(rr) * rr * rr * x2;
    if (Math.sign(zz) * a2 * z2 > k) return Math.sqrt(x2 + z2) * il2 - r2;
    if (Math.sign(yy) * a2 * y2 < k) return Math.sqrt(x2 + y2) * il2 - r1;
    return (Math.sqrt(x2 * a2 * il2) + yy * rr) * il2 - r1;
  };
}

/** A block with rounded edges: `half` is how far it reaches from its middle, `round` the radius of its edges. */
export function box(c: V3, half: V3, round: number, tilt?: V3): Shape {
  const m = tilt ? inverseRotation(tilt) : null;
  const r = Math.min(round, half[0], half[1], half[2]);
  const [hx, hy, hz] = [half[0] - r, half[1] - r, half[2] - r];
  return (x, y, z) => {
    let px = x - c[0];
    let py = y - c[1];
    let pz = z - c[2];
    if (m) {
      const qx = m[0]! * px + m[1]! * py + m[2]! * pz;
      const qy = m[3]! * px + m[4]! * py + m[5]! * pz;
      pz = m[6]! * px + m[7]! * py + m[8]! * pz;
      px = qx;
      py = qy;
    }
    const qx = Math.abs(px) - hx;
    const qy = Math.abs(py) - hy;
    const qz = Math.abs(pz) - hz;
    return Math.hypot(Math.max(qx, 0), Math.max(qy, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qy, qz), 0) - r;
  };
}

/**
 * A flat-ended cone from a to b, with a radius at each end: a cylinder when they are the same. `round` softens
 * its edges without making it any bigger.
 */
export function cone(a: V3, b: V3, r1: number, r2: number, round = 0): Shape {
  const long = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) || 1e-6;
  const e = Math.min(round, long * 0.45, Math.max(r1, r2));
  // Drawn in by its rounding at every face, then grown back by it.
  const ux = (b[0] - a[0]) / long, uy = (b[1] - a[1]) / long, uz = (b[2] - a[2]) / long;
  const ax = a[0] + ux * e, ay = a[1] + uy * e, az = a[2] + uz * e;
  const bx = (long - 2 * e) * ux, by = (long - 2 * e) * uy, bz = (long - 2 * e) * uz;
  const ra = Math.max(0, r1 - e);
  const rb = Math.max(0, r2 - e);
  const rba = rb - ra;
  const baba = bx * bx + by * by + bz * bz;
  const k = rba * rba + baba;
  return (x, y, z) => {
    const px = x - ax, py = y - ay, pz = z - az;
    const papa = px * px + py * py + pz * pz;
    const paba = (px * bx + py * by + pz * bz) / baba;
    const across = Math.sqrt(Math.max(0, papa - paba * paba * baba));
    const cax = Math.max(0, across - (paba < 0.5 ? ra : rb));
    const cay = Math.abs(paba - 0.5) - 0.5;
    const f = Math.min(1, Math.max(0, (rba * (across - ra) + paba * baba) / k));
    const cbx = across - ra - f * rba;
    const cby = paba - f;
    const sign = cbx < 0 && cay < 0 ? -1 : 1;
    return sign * Math.sqrt(Math.min(cax * cax + cay * cay * baba, cbx * cbx + cby * cby * baba)) - e;
  };
}

/** A ring lying flat round c: `r` from its middle to the middle of the band, `thick` the band's own radius. */
export function ring(c: V3, r: number, thick: number, tilt?: V3): Shape {
  const m = tilt ? inverseRotation(tilt) : null;
  return (x, y, z) => {
    let px = x - c[0];
    let py = y - c[1];
    let pz = z - c[2];
    if (m) {
      const qx = m[0]! * px + m[1]! * py + m[2]! * pz;
      const qy = m[3]! * px + m[4]! * py + m[5]! * pz;
      pz = m[6]! * px + m[7]! * py + m[8]! * pz;
      px = qx;
      py = qy;
    }
    return Math.hypot(Math.hypot(px, pz) - r, py) - thick;
  };
}

export const part = (shape: Shape, color: string, k = 0.05): Part => ({ shape, color, k, mirror: false });
/** The same solid on both sides: define it on the right (+x). */
export const pair = (shape: Shape, color: string, k = 0.05): Part => ({ shape, color, k, mirror: true });
export const paint = (shape: Shape, color: string, soft = 0.02): Paint => ({ shape, color, soft, mirror: false });
export const paintPair = (shape: Shape, color: string, soft = 0.02): Paint => ({ shape, color, soft, mirror: true });

/**
 * How much of each solid's melt is kept. Below 1 the joins tighten, so a small solid reads as a defined form
 * instead of a swelling under the skin.
 */
export const CRISP = 0.6;

/** All the solids as one surface. */
export function field(parts: Part[]): Shape {
  return (x, y, z) => {
    let d = Infinity;
    const ax = Math.abs(x);
    for (const p of parts) {
      const e = p.shape(p.mirror ? ax : x, y, z);
      const k = p.k * CRISP;
      const h = Math.max(k - Math.abs(d - e), 0) / k;
      d = Math.min(d, e) - h * h * k * 0.25;
    }
    return d;
  };
}

/** sRGB hex to linear rgb, which is what a vertex colour holds. */
export function linear(hex: string): [number, number, number] {
  const n = Number.parseInt(hex.slice(1), 16);
  const f = (c: number) => {
    const v = c / 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  };
  return [f((n >> 16) & 255), f((n >> 8) & 255), f(n & 255)];
}

/** The colour of the surface at a point: the solids' own colours melted the way their forms are, then the paint. */
export function colourer(parts: Part[], paints: Paint[]): (x: number, y: number, z: number, out: Float32Array, at: number) => void {
  const solid = parts.map((p) => linear(p.color));
  const laid = paints.map((p) => linear(p.color));
  return (x, y, z, out, at) => {
    let d = Infinity;
    let r = 0;
    let g = 0;
    let b = 0;
    const ax = Math.abs(x);
    parts.forEach((p, i) => {
      const e = p.shape(p.mirror ? ax : x, y, z);
      const k = p.k * CRISP;
      const h = Math.max(k - Math.abs(d - e), 0) / k;
      const half = h * h * 0.5;
      const m = e < d ? 1 - half : half;
      const c = solid[i]!;
      r += (c[0] - r) * m;
      g += (c[1] - g) * m;
      b += (c[2] - b) * m;
      d = Math.min(d, e) - half * k * 0.5;
    });
    paints.forEach((p, i) => {
      const e = p.shape(p.mirror ? ax : x, y, z);
      const t = Math.min(1, Math.max(0, 0.5 - e / (2 * p.soft)));
      const m = t * t * (3 - 2 * t);
      const c = laid[i]!;
      r += (c[0] - r) * m;
      g += (c[1] - g) * m;
      b += (c[2] - b) * m;
    });
    out[at] = r;
    out[at + 1] = g;
    out[at + 2] = b;
  };
}
