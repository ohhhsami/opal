// How a hatchling holds its body and limbs while it walks, fidgets, and writes at the board.
// Plain numbers in the sculpt's own units (about one tall), so it runs and tests without a GPU.
import type { Gait } from "./form.ts";

/** An arm or front leg: swung forward about the shoulder and held out from the body, in radians. */
export type Arm = { swing: number; out: number };
/** A foot: how far forward of where it rests, and how high off the floor. */
export type Foot = { fore: number; lift: number };
/**
 * Right first, then left. `y` lifts all of it off the floor and `rise` lifts the trunk on its legs.
 * `stand` is how far one that sits is up on all fours, and `nod` tips its head on its neck.
 * `pen` is how far a pen is out, `glad` how pleased it looks, both 0 to 1.
 */
export type Motion = { y: number; rise: number; stand: number; nod: number; pitch: number; roll: number; yaw: number; stretch: number; arms: [Arm, Arm]; feet: [Foot, Foot]; pen: number; glad: number };

export const rest = (): Motion => ({ y: 0, rise: 0, stand: 0, nod: 0, pitch: 0, roll: 0, yaw: 0, stretch: 0, arms: [{ swing: 0, out: 0 }, { swing: 0, out: 0 }], feet: [{ fore: 0, lift: 0 }, { fore: 0, lift: 0 }], pen: 0, glad: 0 });

/** How far it travels in one full cycle of its gait, at a walk and at a run. */
export const CYCLE: Record<Gait, readonly [number, number]> = { trot: [0.36, 0.66], waddle: [0.27, 0.4], hop: [0.44, 0.62], scurry: [0.2, 0.3] };

const TAU = Math.PI * 2;
const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
/** One leg's cycle: on the floor and sliding back for the first half, lifted and brought forward for the second. */
const leg = (p: number, reach: number, height: number): Foot => ({ fore: Math.cos(p) * reach, lift: Math.max(0, -Math.sin(p)) ** 0.8 * height });

/** The pose at `phase` of a gait (a full turn is one cycle), going at `pace` 0 to 1. */
export function stride(gait: Gait, phase: number, pace: number): Motion {
  const m = rest();
  const a = Math.min(1, pace * 1.6);
  const run = smooth(0.62, 0.95, pace);
  const p = phase;
  if (gait === "trot") {
    // Up off its haunches onto all fours: the body tips forward, the head stays up, the legs hang straight.
    // A walk moves the legs in diagonal pairs. At a run it bounds: front pair, then hind pair, then a moment in the air.
    const f = 0.42 + 0.3 * run;
    const front = [p, p + Math.PI * (1 - run) + 0.5 * run];
    const hind = [p + Math.PI + 0.3 * run, p + Math.PI * run + 0.8 * run];
    const air = Math.max(0, Math.sin(p - 1.9));
    m.stand = a;
    m.pitch = 0.72 * a + Math.sin(p - 0.5) * 0.16 * run * a;
    m.nod = -0.62 * a - Math.sin(p - 0.5) * 0.1 * run * a + Math.sin(2 * p) * 0.03 * a;
    m.arms = front.map((q) => ({ swing: m.pitch + (Math.cos(q) * f + Math.max(0, -Math.sin(q)) * 0.22) * a, out: 0 })) as [Arm, Arm];
    m.feet = hind.map((q) => leg(q, (0.085 + 0.05 * run) * a, (0.05 + 0.035 * run) * a)) as [Foot, Foot];
    m.rise = 0.135 * a + (0.5 - 0.5 * Math.cos(2 * p)) * 0.014 * a * (1 - run);
    m.y = air * 0.085 * run;
    m.yaw = -Math.cos(p) * 0.06 * a * (1 - run);
    m.roll = -Math.sin(p) * 0.035 * a * (1 - run);
    m.stretch = Math.sin(p - 1.9) * 0.04 * run;
  } else if (gait === "waddle" || gait === "scurry") {
    // Two feet, one after the other, the body rocking over whichever is down.
    const low = gait === "scurry";
    m.feet = [leg(p, (low ? 0.06 : 0.075 + 0.03 * run) * a, (low ? 0.03 : 0.05 + 0.02 * run) * a), leg(p + Math.PI, (low ? 0.06 : 0.075 + 0.03 * run) * a, (low ? 0.03 : 0.05 + 0.02 * run) * a)];
    m.roll = -Math.sin(p) * (low ? 0.04 : 0.13) * a;
    m.yaw = -Math.cos(p) * (low ? 0.05 : 0.09) * a;
    m.rise = (0.5 - 0.5 * Math.cos(2 * p)) * (low ? 0.008 : 0.022) * a;
    m.pitch = (low ? 0.24 : 0.1) * a + Math.sin(2 * p) * 0.03 * a;
    // A bird holds its wings out a little for balance, more at a run. A hamster's arms pump.
    m.arms = low ? [{ swing: Math.cos(p + Math.PI) * 0.35 * a, out: 0 }, { swing: Math.cos(p) * 0.35 * a, out: 0 }] : [{ swing: 0, out: (0.22 + 0.45 * run + Math.sin(2 * p) * 0.08) * a }, { swing: 0, out: (0.22 + 0.45 * run - Math.sin(2 * p) * 0.08) * a }];
  } else {
    // A hop: gather, push off with both hind feet, stretch out through the air, land and gather again.
    const u = (((p % TAU) + TAU) % TAU) / TAU;
    const air = u > 0.16 && u < 0.8 ? Math.sin((Math.PI * (u - 0.16)) / 0.64) : 0;
    const gather = Math.max(0, Math.cos(TAU * u)) ** 2;
    m.y = air * (0.2 + 0.08 * run) * a;
    m.stretch = (air * 0.09 - gather * 0.1) * a;
    m.pitch = (0.1 + Math.sin(TAU * (u - 0.08)) * 0.2) * a;
    const kick = Math.sin(TAU * (u - 0.3));
    m.feet = [0, 1].map(() => ({ fore: -kick * 0.1 * a, lift: air * 0.03 * a })) as [Foot, Foot];
    m.arms = [0, 1].map(() => ({ swing: (0.15 + air * 0.55 - gather * 0.2) * a, out: 0 })) as [Arm, Arm];
  }
  return m;
}

/** How long one round at the board takes: writing, standing back to read it over, a nod, and on. */
export const ROUND = 9.8;

/**
 * At the board. It writes with the pen in its left hand, a line at a time, then stands back, looks round at
 * you, nods, and goes on. `reach` is how this species holds an arm up to write.
 */
export function desk(t: number, reach: readonly [number, number]): Motion {
  const m = rest();
  const u = ((t % ROUND) + ROUND) % ROUND;
  // 1 while writing, 0 while standing back.
  const writing = 1 - smooth(5.6, 6.1, u) + smooth(ROUND - 0.5, ROUND, u);
  const back = 1 - writing;
  const look = smooth(6.2, 6.7, u) * (1 - smooth(7.6, 8.1, u));
  const nod = u > 8.1 && u < 9.1 ? Math.sin((u - 8.1) * TAU * 2) : 0;
  // Each line runs out from the body and starts again, with the quick small strokes of letters on top.
  const line = (u % 1.4) / 1.4;
  const along = line < 0.82 ? line / 0.82 : 1 - smooth(0.82, 1, line);
  const letters = Math.sin(t * 17) * 0.07 + Math.sin(t * 11.3) * 0.04;
  m.arms[1] = { swing: reach[0] * (0.45 + 0.55 * writing) + letters * writing + nod * 0.05, out: reach[1] * (0.25 + writing * (0.3 + 0.45 * along)) + Math.cos(t * 17) * 0.03 * writing };
  m.arms[0] = { swing: 0.12 * writing, out: 0.1 * back };
  m.pitch = 0.07 * writing - 0.07 * back + nod * 0.07;
  m.roll = 0.03 * Math.sin(t * 1.3) * writing + 0.11 * back * (1 - look);
  m.yaw = (along - 0.5) * -0.16 * writing - 1.25 * look;
  m.rise = Math.abs(letters) * 0.05 * writing + Math.max(0, nod) * 0.012;
  m.stretch = 0.035 * writing + nod * 0.02;
  // It shifts its weight from foot to foot as the line goes along.
  m.feet = [{ fore: 0, lift: Math.max(0, Math.sin(t * 1.3)) ** 6 * 0.03 * writing }, { fore: 0, lift: Math.max(0, -Math.sin(t * 1.3)) ** 6 * 0.03 * writing }];
  m.pen = 1;
  m.glad = Math.max(look, Math.abs(nod) > 0.2 ? 1 : 0);
  return m;
}

/** Something small to do while standing about, `u` from 0 to 1: wash a paw, flutter, sit up and sniff. */
export function fidget(gait: Gait, u: number, t: number): Motion {
  const m = rest();
  const k = Math.sin(Math.PI * Math.min(1, Math.max(0, u))) ** 0.6;
  if (gait === "waddle") {
    const flap = 0.55 + Math.sin(t * 22) * 0.35;
    m.arms = [{ swing: 0, out: flap * k }, { swing: 0, out: flap * k }];
    m.stretch = 0.04 * k;
    m.roll = Math.sin(t * 22) * 0.02 * k;
  } else if (gait === "hop") {
    m.arms = [{ swing: 0.5 * k, out: 0 }, { swing: 0.5 * k, out: 0 }];
    m.stretch = 0.07 * k;
    m.pitch = -0.08 * k;
    m.yaw = Math.sin(t * 3.1) * 0.25 * k;
  } else {
    // A paw brought up to the face and rubbed.
    m.arms[0] = { swing: (1.55 + Math.sin(t * 9) * 0.22) * k, out: -0.12 * k };
    m.roll = -0.07 * k;
    m.pitch = 0.06 * k;
    if (gait === "scurry") m.arms[1] = { swing: (1.1 + Math.cos(t * 9) * 0.2) * k, out: -0.1 * k };
  }
  return m;
}

/** `a` moved toward `b` by `k`, 0 to 1. */
export function mix(a: Motion, b: Motion, k: number): Motion {
  const l = (x: number, y: number) => x + (y - x) * k;
  return {
    y: l(a.y, b.y), rise: l(a.rise, b.rise), stand: l(a.stand, b.stand), nod: l(a.nod, b.nod), pitch: l(a.pitch, b.pitch), roll: l(a.roll, b.roll), yaw: l(a.yaw, b.yaw), stretch: l(a.stretch, b.stretch), pen: l(a.pen, b.pen), glad: l(a.glad, b.glad),
    arms: [0, 1].map((i) => ({ swing: l(a.arms[i]!.swing, b.arms[i]!.swing), out: l(a.arms[i]!.out, b.arms[i]!.out) })) as [Arm, Arm],
    feet: [0, 1].map((i) => ({ fore: l(a.feet[i]!.fore, b.feet[i]!.fore), lift: l(a.feet[i]!.lift, b.feet[i]!.lift) })) as [Foot, Foot],
  };
}
