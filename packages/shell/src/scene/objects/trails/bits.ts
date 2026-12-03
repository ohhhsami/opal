// What a hatchling leaves behind it as it moves about the room (plan/22-room-life.md, Traces). Its way is kept as
// crumbs, one for each short length of floor covered, so standing still leaves nothing and legs and wings leave
// the same. Each crumb is a bit or two of the creature's own shape, and where a bit has got to is a function of
// its crumb and its age alone: seeded, nothing made per frame. Plain numbers, tested without a GPU. A ribbon
// reads the same crumbs (ribbon.ts); `Trails.tsx` draws both.
import { TRAIL_FILLS, TRAIL_RIBBONS, TRAIL_SHAPES } from "@egg/schema/creature";
import type { CreatureTrail } from "@egg/schema/creature";
import { rnd } from "../sparks.ts";

/** The most bits the whole room ever shows. */
export const BUDGET = 1024;
/** How many crumbs one creature's way is kept as. */
export const CRUMBS = 96;
/** A crumb: where it was dropped, which way the creature was going, when, the how-manyth it is, and whether it was dropped on the floor. */
const STRIDE = 8;
/** How long a bit lasts when its trail leaves `life` alone, in seconds, and how far apart crumbs are dropped. */
export const LIFE = 0.7;
export const GAP = 0.062;
/** How wide a bit is when its trail leaves `size` alone. */
export const SIZE = 0.055;
/** A ribbon's crumbs are close, so it bends smoothly: how many segments it has at most. */
export const SEGMENTS = 24;
/** Just over the floor, where what lies on it is drawn. */
export const FLOOR = 0.012;
/** How high one must be to count as in the air: there nothing is laid on the floor. */
const ALOFT = 0.22;

const TAU = Math.PI * 2;
const SHAPE = Object.fromEntries(TRAIL_SHAPES.map((s, i) => [s, i])) as Record<CreatureTrail["shape"], number>;
/** Shapes that point the way the creature went. */
const POINTED: ReadonlySet<string> = new Set(["dash", "chevron", "zigzag"]);
const smooth = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

export const isRibbon = (t: CreatureTrail): boolean => TRAIL_RIBBONS.includes(t.shape);
/** How long a ribbon is, in the room's units. */
export const ribbonLength = (t: CreatureTrail): number => Math.min(1.2, (t.shape === "flag" ? 0.36 : t.shape === "streak" ? 0.5 : 0.7) * t.life);
/** How long a bit, or a length of ribbon, is there to be seen. */
export const lasts = (t: CreatureTrail): number => (isRibbon(t) ? 0.8 * Math.sqrt(t.life) : LIFE * Math.sqrt(t.life) * 1.25);

/**
 * One creature's way. `h` is how tall it stands in the room and `hover` how high it hangs; `tints` are its three
 * colours as the renderer takes them, and `colours` how many of them it uses.
 */
export type Trace = {
  trail: CreatureTrail;
  seed: number;
  h: number;
  hover: number;
  tints: number[];
  colours: number;
  crumbs: Float32Array;
  /** How many crumbs it has dropped in all. */
  count: number;
  /** Where it was last seen, how far it has gone since its last crumb, and which way it is going. */
  x: number; y: number; z: number;
  gone: number;
  dx: number; dz: number;
  placed: boolean;
  /** It has set off since it was last put down, so which way it goes is known. */
  aimed: boolean;
  /** When it last dropped a crumb. */
  last: number;
};

export function trace(trail: CreatureTrail, seed: number, h: number, hover: number, tints: number[], colours = 3): Trace {
  return { trail, seed, h, hover, tints, colours: Math.min(3, Math.max(1, colours)), crumbs: new Float32Array(CRUMBS * STRIDE), count: 0, x: 0, y: 0, z: 0, gone: 0, dx: 1, dz: 0, placed: false, aimed: false, last: -Infinity };
}

/** How far apart its crumbs are. `share` thins a busy room's bits; a ribbon keeps its own. */
export function gapOf(t: Trace, share: number): number {
  if (isRibbon(t.trail)) return ribbonLength(t.trail) / (SEGMENTS - 2);
  // Never so close that one at a run would drop more than are kept before the first has gone.
  return Math.max(GAP / (t.trail.rate * Math.max(0.2, share)), (lasts(t.trail) * 1.4) / CRUMBS);
}

/** How much of its bits each keeps when `n` are on the move at once. */
export const shareFor = (n: number): number => Math.min(1, Math.max(0.3, 5 / Math.max(1, n)));

/**
 * The creature is here now. Drops a crumb for each gap of floor it has covered since it was last seen, evenly
 * however long the frame was. `leaving` false only keeps its place, for one that is held, hidden or asleep.
 * A jump across the room (a bus, a bed, a new layout) drops nothing.
 */
export function follow(t: Trace, x: number, y: number, z: number, time: number, share: number, leaving = true): void {
  const mx = x - t.x, mz = z - t.z;
  const d = Math.hypot(mx, mz);
  if (!t.placed || !leaving || d > 0.6) {
    t.x = x; t.y = y; t.z = z; t.gone = 0;
    t.placed = true;
    t.aimed = false;
    return;
  }
  if (d < 1e-5) { t.y = y; return; }
  // Which way it goes is eased, so a crumb's bits do not jump as it is nudged aside.
  const k = t.aimed ? Math.min(1, d / 0.05) : 1;
  t.aimed = true;
  const hx = t.dx + (mx / d - t.dx) * k, hz = t.dz + (mz / d - t.dz) * k;
  const hl = Math.hypot(hx, hz) || 1;
  t.dx = hx / hl; t.dz = hz / hl;
  const gap = gapOf(t, share);
  let at = gap - t.gone;
  while (at <= d) {
    const u = at / d;
    const o = (t.count % CRUMBS) * STRIDE;
    const cy = t.y + (y - t.y) * u;
    t.crumbs[o] = t.x + mx * u;
    t.crumbs[o + 1] = cy;
    t.crumbs[o + 2] = t.z + mz * u;
    t.crumbs[o + 3] = t.dx;
    t.crumbs[o + 4] = t.dz;
    t.crumbs[o + 5] = time;
    t.crumbs[o + 6] = t.count;
    t.crumbs[o + 7] = cy < ALOFT ? 1 : 0;
    t.count++;
    t.last = time;
    at += gap;
  }
  t.gone = d - (at - gap);
  t.x = x; t.y = y; t.z = z;
}

/** True while anything of it may still show. */
export const live = (t: Trace, time: number): boolean => time - t.last < lasts(t.trail) * 1.6 + 0.3;

/** One bit: where, how wide and tall, how much shows, its shape and how it is drawn, how it is turned, which colour. */
export type Bit = { x: number; y: number; z: number; w: number; h: number; alpha: number; shape: number; fill: number; turn: number; tint: number };
export const bit = (): Bit => ({ x: 0, y: 0, z: 0, w: 0, h: 0, alpha: 0, shape: 0, fill: 0, turn: 0, tint: 0 });
/** Where the room is seen from. */
export type Eye = { x: number; y: number; z: number };

/** How many bits a crumb is: those flung about come in pairs. */
export const perCrumb = (t: CreatureTrail): number => (t.way === "scatter" || t.way === "orbit" || t.way === "flicker" ? 2 : 1);

/**
 * Bit `j` of the crumb in place `slot`, at the scene's time. False when it has none there, or it has gone.
 * What is laid on the floor is drawn as seen from `eye`: as wide as it is, and as shallow as the floor looks.
 */
export function bitAt(t: Trace, slot: number, j: number, time: number, eye: Eye, o: Bit): boolean {
  if (slot >= Math.min(t.count, CRUMBS)) return false;
  const c = t.crumbs, at = slot * STRIDE;
  const n = c[at + 6]!;
  const key = t.seed * 31 + j * 7919;
  const tr = t.trail;
  const age = time - c[at + 5]!;
  const life = LIFE * Math.sqrt(tr.life) * (0.75 + 0.5 * rnd(key, n, 1));
  if (age < 0 || age >= life) return false;
  const u = age / life;
  const dx = c[at + 3]!, dz = c[at + 4]!;
  // To its right as it goes, level with the floor.
  const sx = -dz, sz = dx;
  const low = tr.floor && c[at + 7]! > 0.5;
  const spread = tr.spread;
  const size = SIZE * tr.size * (0.82 + 0.36 * rnd(key, n, 2));
  const r3 = rnd(key, n, 3), r4 = rnd(key, n, 4), r5 = rnd(key, n, 5);
  // It comes off the back of the body, at its middle, or from under it.
  let x = c[at]! - dx * 0.09;
  let z = c[at + 2]! - dz * 0.09;
  let y = low ? FLOOR : c[at + 1]! + (t.hover + 0.34 + 0.3 * r3) * t.h;
  let w = size, h = size, turn = 0, alpha = 1 - smooth(0.6, 1, u);
  let flat = low;
  let vx = dx, vy = 0, vz = dz;
  switch (tr.way) {
    case "stay": {
      const s = 1 - 0.7 * u ** 1.5;
      x += sx * (r4 - 0.5) * 0.05 * spread; z += sz * (r4 - 0.5) * 0.05 * spread;
      if (!low) y += (r5 - 0.5) * 0.06 * spread;
      w *= s; h *= s;
      break;
    }
    case "rise": {
      y += (0.15 + 0.13 * r4) * age * (0.8 + 0.2 * spread);
      const sway = Math.sin(age * 3.1 + r5 * TAU) * 0.035 * spread;
      x += sx * sway + sway * 0.6; z += sz * sway;
      w *= 1 - 0.45 * u; h *= 1 - 0.45 * u;
      flat = false;
      break;
    }
    case "fall": {
      // Tossed up a little, then down to the floor, where it lies.
      const toss = (low ? 0.9 : 0.45) * r4 * spread;
      const drift = (r5 - 0.5) * 0.16 * spread * (1 - Math.exp(-age / 0.3));
      x += sx * drift + drift * 0.5; z += sz * drift;
      // It is down a little past half its time, however short that is; from high in the air it may not get there.
      const land = life * 0.55;
      const fell = y + toss * age - Math.min(6, (y - FLOOR + toss * land) / (land * land)) * age * age;
      flat = fell <= FLOOR;
      y = Math.max(FLOOR, fell);
      if (flat) { w *= 1.2; h *= 1.2; }
      break;
    }
    case "scatter": {
      const side = (j & 1 ? -1 : 1) * (0.5 + r4) * 0.2 * spread;
      const up = (0.1 + 0.3 * r5) * (0.6 + 0.4 * spread);
      const out = 0.24 * (1 - Math.exp(-age / 0.24));
      vx = sx * side + side * 0.5 - dx * 0.25; vy = up; vz = sz * side - dz * 0.25;
      x += vx * out; z += vz * out;
      y = Math.max(FLOOR, y + up * out - 0.22 * age * age);
      w *= 1 - 0.6 * u; h *= 1 - 0.6 * u;
      flat = false;
      break;
    }
    case "orbit": {
      const a = r4 * TAU + (j & 1 ? Math.PI : 0) + age * (4.2 + 2.6 * r5) * (rnd(key, 0, 6) < 0.5 ? -1 : 1);
      const rad = (0.07 + 0.06 * r5) * spread * (1 - 0.45 * u) * (t.h / 0.5);
      x += sx * Math.cos(a) * rad + Math.cos(a) * rad * 0.4; z += sz * Math.cos(a) * rad;
      y = Math.max(FLOOR, y + Math.sin(a) * rad);
      w *= 1 - 0.5 * u; h *= 1 - 0.5 * u;
      turn = POINTED.has(tr.shape) || tr.shape === "arc" ? a : 0;
      flat = false;
      break;
    }
    case "step": {
      // On a grid of its own squares, climbing one at a time, and gone a third at a time.
      const cell = SIZE * tr.size;
      const hop = Math.min(3, Math.floor(age / (0.22 + 0.25 * r4)));
      x = Math.round((x + (r5 - 0.5) * 2.4 * cell * spread) / cell) * cell;
      y = low ? FLOOR : Math.round((y + hop * cell) / cell) * cell;
      w = h = cell * 0.92;
      alpha = u < 0.5 ? 1 : u < 0.75 ? 0.66 : 0.33;
      break;
    }
    case "swell": {
      const s = 0.45 + 1.75 * (1 - (1 - u) ** 2) * (0.6 + 0.4 * spread);
      w *= s; h *= s;
      alpha = (1 - u) ** 1.4;
      break;
    }
    case "tumble": {
      const sway = Math.sin(age * 2.6 + r4 * TAU) * 0.05 * spread;
      x += sx * sway + sway * 0.6; z += sz * sway;
      y = Math.max(FLOOR, y - (0.1 + 0.14 * r5) * age);
      turn = r4 * TAU + (2 + 3.5 * r5) * age * (r3 < 0.5 ? -1 : 1);
      // It turns over as it goes: edge on, then face on.
      w *= Math.max(0.14, Math.abs(Math.cos(age * (3 + 3 * r4) + r5 * TAU)));
      flat = false;
      break;
    }
    case "flicker": {
      // A new place and a blink, some fourteen times a second.
      const tick = Math.floor(age / 0.07);
      x += (rnd(key + tick, n, 7) - 0.5) * 0.2 * spread;
      if (!low) y = c[at + 1]! + (t.hover + 0.1 + 0.8 * rnd(key + tick, n, 8)) * t.h;
      alpha *= rnd(key + tick, n, 9) < 0.62 ? 1 : 0;
      break;
    }
    case "weave": {
      if (low) {
        // To one side and then the other, as feet fall.
        const side = (n & 1 ? -1 : 1) * 0.06 * spread;
        x += sx * side; z += sz * side;
      } else y += Math.sin(n * 0.85) * 0.07 * spread;
      const s = 1 - 0.5 * u ** 2;
      w *= s; h *= s;
      break;
    }
  }
  // What points the way it went is turned to it, as that looks from here.
  const depth = Math.hypot(eye.y - y, eye.z - z) || 1;
  const tip = Math.min(1, Math.max(0.12, (eye.y - y) / depth));
  if (tr.way !== "orbit" && tr.way !== "tumble" && POINTED.has(tr.shape) && tr.way !== "flicker") {
    turn = Math.atan2(vy * Math.sqrt(1 - tip * tip) - vz * tip, vx);
  }
  if (flat) {
    // Lying on the floor it is as shallow as the floor looks from here; one that points keeps its length along its way.
    const along = POINTED.has(tr.shape) ? Math.max(0.3, Math.hypot(dx, dz * tip)) : 1;
    w *= along;
    h *= tip / along;
    y = FLOOR;
  }
  o.x = x; o.y = y; o.z = z; o.w = w; o.h = h;
  o.alpha = Math.min(1, age / 0.07) * alpha;
  o.shape = SHAPE[tr.shape];
  o.fill = TRAIL_FILLS.indexOf(tr.fill);
  o.turn = turn;
  o.tint = Math.min(t.colours - 1, Math.floor(rnd(key, n, 10) * t.colours));
  return o.alpha > 0.01 && w > 0.001;
}

/** What the renderer is given: each bit's place and turn, its colour and how much shows, its size, shape and fill. */
export type Buffers = { place: Float32Array; paint: Float32Array; form: Float32Array };
export const buffers = (): Buffers => ({ place: new Float32Array(BUDGET * 4), paint: new Float32Array(BUDGET * 4), form: new Float32Array(BUDGET * 4) });

const one = bit();

/** Every bit out now, written to the front of `out`. `fold` shrinks them away as the room is left. Returns how many. */
export function fill(traces: readonly Trace[], time: number, eye: Eye, fold: number, out: Buffers): number {
  let n = 0;
  for (let k = 0; k < traces.length; k++) {
    const t = traces[k]!;
    if (isRibbon(t.trail)) continue;
    const per = perCrumb(t.trail);
    const held = Math.min(t.count, CRUMBS);
    for (let slot = 0; slot < held && n < BUDGET; slot++) {
      for (let j = 0; j < per && n < BUDGET; j++) {
        if (!bitAt(t, slot, j, time, eye, one)) continue;
        out.place[n * 4] = one.x;
        out.place[n * 4 + 1] = one.y;
        out.place[n * 4 + 2] = one.z;
        out.place[n * 4 + 3] = one.turn;
        out.paint[n * 4] = t.tints[one.tint * 3]!;
        out.paint[n * 4 + 1] = t.tints[one.tint * 3 + 1]!;
        out.paint[n * 4 + 2] = t.tints[one.tint * 3 + 2]!;
        out.paint[n * 4 + 3] = one.alpha * fold;
        out.form[n * 4] = one.w * fold;
        out.form[n * 4 + 1] = one.h * fold;
        out.form[n * 4 + 2] = one.shape;
        out.form[n * 4 + 3] = one.fill;
        n++;
      }
    }
  }
  return n;
}

/** The crumb dropped `back` crumbs ago, newest first: its place in the crumbs, or -1 when there is none. */
export function crumbBack(t: Trace, back: number): number {
  if (back >= Math.min(t.count, CRUMBS)) return -1;
  return ((t.count - 1 - back) % CRUMBS) * STRIDE;
}
