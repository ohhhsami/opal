// A new hatchling's arrival as plain numbers, tested without a GPU: the stork flies in with the egg in a sling,
// lets it fall onto the pen and flies off, and the egg rocks and hatches. Times are seconds from the start.

export const ARRIVAL_S = 5.6;
/** When each beat falls. */
export const BEATS = { over: 1.9, drop: 2.2, land: 2.68, hatch: 4.4, away: 4.6 } as const;
/** How big the stork is, and where the egg's base sits in its sling, in its own frame (beak along +z). */
export const STORK_SCALE = 1.25;
export const SLING = [0, -0.3, 0.6] as const;
/**
 * Several can come at once, each in a lane of its own so no two storks or eggs meet: its own place in the pen
 * (across and from the middle back or forward), and its own height to fly at and hang at. Each starts a little
 * after the one before. Past the last lane, a newcomer waits for one to come free.
 */
export const LANES = [
  { dx: 0.1, dz: 0.15, hover: 1.6 },
  { dx: -0.25, dz: -0.6, hover: 2.25 },
  { dx: -0.6, dz: 0.6, hover: 1.5 },
  { dx: -0.9, dz: -0.2, hover: 2.2 },
  { dx: 0.5, dz: 0.65, hover: 1.55 },
  { dx: 0.85, dz: -0.35, hover: 2.3 },
] as const;
/** Seconds between one stork setting off and the next. */
export const STAGGER = 1.2;
/** How long one waits after another set off whose way it would cross: until that one has flown clear. */
const CLEAR = 3.4;

/**
 * The lane and start of a newcomer, `now` seconds on the same clock as those already coming. The first lane free,
 * a stagger after the last to set off, and clear of any whose way it would cross. With none free, the first to
 * come free.
 */
export function schedule(coming: { lane: number; t0: number }[], now: number): { lane: number; t0: number } {
  const freeAt = LANES.map((_, k) => Math.max(-Infinity, ...coming.filter((c) => c.lane === k).map((c) => c.t0 + ARRIVAL_S)));
  const base = Math.max(now, ...coming.map((c) => c.t0 + STAGGER));
  let lane = freeAt.findIndex((f) => f <= base);
  if (lane < 0) lane = freeAt.indexOf(Math.min(...freeAt));
  let t0 = Math.max(base, freeAt[lane]!);
  // One flying at about the same height, or landing to its left (whose way it would cross), must be gone first.
  const own = LANES[lane]!;
  for (const c of coming) {
    const o = LANES[c.lane]!;
    if (c.t0 + ARRIVAL_S > t0 && (o.dx < own.dx || Math.abs(o.hover - own.hover) < 0.5)) t0 = Math.max(t0, c.t0 + CLEAR);
  }
  return { lane, t0 };
}

/** Where a lane's egg lands, in a pen centred at `pen` and `rx` wide either side. */
export function landingFor(lane: number, pen: { x: number; z: number; rx: number }): { x: number; z: number } {
  const l = LANES[lane % LANES.length]!;
  return { x: pen.x + l.dx * Math.min(1, pen.rx / 1.1), z: pen.z + l.dz };
}

type P = [number, number, number];
export type StorkFrame = { x: number; y: number; z: number; heading: number; pitch: number; flap: number; shown: boolean; carrying: boolean };
export type ArrivalFrame = {
  stork: StorkFrame;
  /** The egg once it is let go: its height off the floor, how far it rocks, how much it squashes. */
  egg: { shown: boolean; y: number; tilt: number; squash: number };
  /** 0 a whole egg, rising to 1 as the shell breaks apart and is gone. */
  shell: number;
  /** How far the hatchling has come out (0 not yet, 1 itself, a little more as it pops), and its first hop. */
  pet: number;
  hop: number;
  /** The burst of light as it hatches. */
  burst: number;
};

const clamp = (v: number) => Math.min(1, Math.max(0, v));
const span = (s: number, a: number, b: number) => clamp((s - a) / (b - a));
const easeOut = (t: number) => 1 - (1 - t) ** 3;
/** Past 1 and back: a pop. */
const backOut = (t: number) => 1 + 2.4 * (t - 1) ** 3 + 1.4 * (t - 1) ** 2;
const bezier = (a: P, c: P, b: P, t: number): P => {
  const u = 1 - t;
  return [0, 1, 2].map((i) => u * u * a[i]! + 2 * u * t * c[i]! + t * t * b[i]!) as P;
};
const tangent = (a: P, c: P, b: P, t: number): P => [0, 1, 2].map((i) => 2 * (1 - t) * (c[i]! - a[i]!) + 2 * t * (b[i]! - c[i]!)) as P;

/** The way it flies: in from high on the left, square over the landing place, and away high to the right. */
function path(land: { x: number; z: number }, hover: number) {
  const over: P = [land.x - SLING[2] * STORK_SCALE, hover, land.z];
  return {
    over,
    in: [[land.x - 6.4, hover + 0.9, land.z - 0.5], [land.x - 2.6, hover + 0.25, land.z], over] as [P, P, P],
    out: [over, [land.x + 0.9, hover + 0.7, land.z], [land.x + 7.2, hover + 2.4, land.z - 0.6]] as [P, P, P],
  };
}

function stork(s: number, land: { x: number; z: number }, hover: number): StorkFrame {
  const p = path(land, hover);
  let at: P;
  let v: P;
  if (s < BEATS.over) {
    const t = easeOut(s / BEATS.over);
    at = bezier(...p.in, t);
    v = tangent(...p.in, Math.min(0.98, t));
  } else if (s < BEATS.drop + 0.12) {
    // Hanging there a moment on quick beats, bobbing a little with each.
    at = [p.over[0], p.over[1] + Math.sin((s - BEATS.over) * 18) * 0.025, p.over[2]];
    v = [1, 0, 0];
  } else {
    // Off it goes, climbing at once, clear of any still coming in below.
    const t = span(s, BEATS.drop + 0.12, BEATS.away) ** 2;
    at = bezier(...p.out, t);
    v = tangent(...p.out, Math.max(0.02, t));
  }
  const level = Math.hypot(v[0], v[2]);
  const hanging = s >= BEATS.over && s < BEATS.drop + 0.12;
  // Gliding in, slow deep beats easing to a glide; hanging, quick ones; leaving, strong ones.
  const flap = hanging ? Math.sin(s * 18) * 0.75 + 0.15 : s < BEATS.over ? Math.sin(s * 7.5) * (0.55 - 0.35 * s / BEATS.over) + 0.1 : Math.sin(s * 10) * 0.65 + 0.15;
  return {
    x: at[0], y: at[1], z: at[2],
    heading: Math.atan2(v[0], v[2]),
    pitch: hanging ? -0.18 : Math.max(-0.35, Math.min(0.35, Math.atan2(-v[1], level))),
    flap,
    shown: s < BEATS.away,
    carrying: s < BEATS.drop,
  };
}

/** Where everything is `s` seconds into the arrival in `lane`, for an egg that lands at `land` on the floor. */
export function arrivalAt(s: number, land: { x: number; z: number }, lane = 0): ArrivalFrame {
  const hover = LANES[lane % LANES.length]!.hover;
  const fromHeight = hover + SLING[1] * STORK_SCALE;
  let y = 0;
  let squash = 1;
  if (s < BEATS.land) y = fromHeight * (1 - span(s, BEATS.drop, BEATS.land) ** 2);
  else {
    // It lands with a squash, and bounces once.
    const b = span(s, BEATS.land, BEATS.land + 0.26);
    y = 0.09 * Math.sin(Math.PI * b);
    squash = 1 - 0.2 * Math.sin(Math.PI * span(s, BEATS.land, BEATS.land + 0.12));
  }
  // It rocks twice, the second time harder, then breaks.
  const w1 = span(s, 3.0, 3.5);
  const w2 = span(s, 3.75, BEATS.hatch);
  const tilt = 0.16 * Math.sin(w1 * Math.PI * 6) * Math.sin(Math.PI * w1) + 0.3 * Math.sin(w2 * Math.PI * 8) * Math.sin(Math.PI * w2);
  const out = span(s, BEATS.hatch, BEATS.hatch + 0.55);
  return {
    stork: stork(s, land, hover),
    egg: { shown: s >= BEATS.drop && s < BEATS.hatch, y, tilt, squash },
    shell: span(s, BEATS.hatch, BEATS.hatch + 0.5),
    pet: s < BEATS.hatch ? 0 : out >= 1 ? 1 : Math.max(0.0001, backOut(out)),
    hop: s < BEATS.hatch ? 0 : 0.3 * Math.sin(Math.PI * span(s, BEATS.hatch + 0.05, BEATS.hatch + 0.55)),
    burst: s < BEATS.hatch ? 0 : Math.max(0, 1 - (s - BEATS.hatch) / 1.1) * 2.4,
  };
}
