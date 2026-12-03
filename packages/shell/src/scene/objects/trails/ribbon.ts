// A trail that is a ribbon (plan/22-room-life.md, Traces): a flag of stripes stood up behind the creature, a thin
// streak that narrows to nothing, or a line laid on the floor. It runs from the creature back along its crumbs
// (bits.ts), waves, and fades with its length and with time, so one that stops loses it. Plain numbers that
// write strips of triangles into what they are given; `Trails.tsx` draws them.
import { crumbBack, FLOOR, lasts, ribbonLength, SEGMENTS } from "./bits.ts";
import type { Eye, Trace } from "./bits.ts";

/** The most strips the room shows: a stripe of a flag is one. */
export const STRIPS = 30;
/** A strip is a row of points, each with a top and a bottom. */
export const POINTS = SEGMENTS + 1;
export const STRIP_VERTS = POINTS * 2;

export type RibbonBuffers = { position: Float32Array; paint: Float32Array };
export const ribbonBuffers = (): RibbonBuffers => ({ position: new Float32Array(STRIPS * STRIP_VERTS * 3), paint: new Float32Array(STRIPS * STRIP_VERTS * 4) });

/** The triangles of every strip, once: two for each segment. */
export function ribbonIndex(): Uint16Array {
  const out = new Uint16Array(STRIPS * SEGMENTS * 6);
  let n = 0;
  for (let s = 0; s < STRIPS; s++) {
    for (let i = 0; i < SEGMENTS; i++) {
      const a = s * STRIP_VERTS + i * 2;
      out[n++] = a; out[n++] = a + 1; out[n++] = a + 2;
      out[n++] = a + 2; out[n++] = a + 1; out[n++] = a + 3;
    }
  }
  return out;
}

/** How many stripes a ribbon has: one for each of its colours when it says them; else a flag has two and the others one. */
export const stripesOf = (t: Trace): number => Math.min(3, t.trail.colours?.length ?? (t.trail.shape === "flag" ? 2 : 1));

const smooth = (a: number, b: number, x: number): number => {
  const k = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return k * k * (3 - 2 * k);
};
// One point of the ribbon: its middle, and across it.
const mid = [0, 0, 0];
const across = [0, 0, 0];

/**
 * One creature's ribbon, written as strips from strip `first` on. Returns how many strips it took: none when
 * nothing of it shows. `fold` shrinks it away as the room is left.
 */
export function ribbon(t: Trace, time: number, eye: Eye, fold: number, first: number, out: RibbonBuffers): number {
  const tr = t.trail;
  const stripes = stripesOf(t);
  if (first + stripes > STRIPS || t.count === 0 || fold <= 0.01) return 0;
  const length = ribbonLength(tr);
  const span = lasts(tr);
  if (time - t.last > span) return 0;
  const flag = tr.shape === "flag", track = tr.shape === "track";
  const half = (flag ? 0.058 : track ? 0.023 : 0.016) * tr.size * (t.h / 0.5) * fold;
  const wave = (flag ? 0.03 : 0.045) * tr.spread;
  const c = t.crumbs;
  // The way along it: from the creature's back to its newest crumb, then crumb to crumb.
  let px = t.x - t.dx * 0.08, py = t.y, pz = t.z - t.dz * 0.08;
  let dx = t.dx, dz = t.dz;
  let s = 0;
  // One that has stopped: its end at the creature goes with the rest.
  let age = time - t.last;
  let n = t.count;
  let low = t.y < 0.22;
  let shows = 0;
  for (let i = 0; i < POINTS; i++) {
    if (i > 0) {
      const at = crumbBack(t, i - 1);
      if (at >= 0) {
        const nx = c[at]! - c[at + 3]! * 0.08, nz = c[at + 2]! - c[at + 4]! * 0.08;
        s += Math.hypot(nx - px, nz - pz);
        px = nx; py = c[at + 1]!; pz = nz;
        dx = c[at + 3]!; dz = c[at + 4]!;
        age = time - c[at + 5]!;
        n = c[at + 6]!;
        low = c[at + 7]! > 0.5;
      } else s = length;
    }
    // Along the way it went it thins out, and what was laid long ago goes whether or not it has moved on.
    const far = Math.min(1, s / length);
    const alpha = (1 - far) ** (flag ? 0.7 : 0.8) * (1 - smooth(span * 0.45, span, age)) * fold;
    if (alpha > 0.01) shows++;
    const sx = -dz, sz = dx;
    if (track) {
      // On the floor, wandering from side to side where its creature wants it to: drawn once, it does not move.
      const off = Math.sin(n * 0.5) * wave * smooth(0, 0.1, s);
      mid[0] = px + sx * off; mid[1] = low ? FLOOR : py + t.hover * t.h; mid[2] = pz + sz * off;
      across[0] = sx; across[1] = 0; across[2] = sz;
    } else {
      // In the air at its middle, held at the creature and freer the further back, as cloth in moving air.
      const free = smooth(0, 0.16, s) * (0.5 + far);
      const beat = s * (flag ? 13 : 17) - time * (flag ? 9 : 7) + t.seed;
      mid[0] = px + sx * Math.cos(beat) * wave * free * 0.6;
      mid[1] = py + (t.hover + (flag ? 0.62 : 0.5)) * t.h + Math.sin(beat) * wave * free - s * (flag ? 0.1 : 0.04);
      mid[2] = pz + sz * Math.cos(beat) * wave * free * 0.6;
      // Across it, square to the way it goes and to where it is seen from, top side up.
      const ex = eye.x - mid[0]!, ey = eye.y - mid[1]!, ez = eye.z - mid[2]!;
      let ax = -dz * ey, ay = dz * ex - dx * ez, az = dx * ey;
      const al = Math.hypot(ax, ay, az) || 1;
      const up = ay < 0 ? -1 : 1;
      ax *= up / al; ay *= up / al; az *= up / al;
      across[0] = ax; across[1] = ay; across[2] = az;
    }
    const wide = half * (flag ? 1 - 0.25 * far : track ? 1 : (1 - far) ** 0.7);
    for (let q = 0; q < stripes; q++) {
      // Stripe `q` of the width, the first on top.
      const top = 1 - (2 * q) / stripes, bottom = 1 - (2 * (q + 1)) / stripes;
      const v = ((first + q) * STRIP_VERTS + i * 2) * 3;
      const p = ((first + q) * STRIP_VERTS + i * 2) * 4;
      for (let e = 0; e < 2; e++) {
        const k = (e ? bottom : top) * wide;
        out.position[v + e * 3] = mid[0]! + across[0]! * k;
        out.position[v + e * 3 + 1] = Math.max(FLOOR, mid[1]! + across[1]! * k);
        out.position[v + e * 3 + 2] = mid[2]! + across[2]! * k;
        const tint = Math.min(t.colours - 1, q) * 3;
        out.paint[p + e * 4] = t.tints[tint]!;
        out.paint[p + e * 4 + 1] = t.tints[tint + 1]!;
        out.paint[p + e * 4 + 2] = t.tints[tint + 2]!;
        out.paint[p + e * 4 + 3] = alpha;
      }
    }
  }
  return shows > 1 ? stripes : 0;
}

/** Every ribbon out now. Returns how many strips were written, from the front of `out`. */
export function ribbons(traces: readonly Trace[], time: number, eye: Eye, fold: number, out: RibbonBuffers): number {
  let n = 0;
  for (let k = 0; k < traces.length; k++) {
    const t = traces[k]!;
    if (t.trail.shape !== "flag" && t.trail.shape !== "streak" && t.trail.shape !== "track") continue;
    n += ribbon(t, time, eye, fold, n, out);
  }
  return n;
}
