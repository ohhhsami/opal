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
 * `pen` is how far a pen is out, `pad` a game pad held in both hands, `phone` a receiver in the right hand,
 * `glad` how pleased it looks, `say` how far its mouth is open on a word, all 0 to 1. `spin` is whole turns on the spot, in radians.
 */
export type Motion = { y: number; rise: number; stand: number; nod: number; pitch: number; roll: number; yaw: number; stretch: number; arms: [Arm, Arm]; feet: [Foot, Foot]; pen: number; pad: number; phone: number; glad: number; say: number; spin: number };

export const rest = (): Motion => ({ y: 0, rise: 0, stand: 0, nod: 0, pitch: 0, roll: 0, yaw: 0, stretch: 0, arms: [{ swing: 0, out: 0 }, { swing: 0, out: 0 }], feet: [{ fore: 0, lift: 0 }, { fore: 0, lift: 0 }], pen: 0, pad: 0, phone: 0, glad: 0, say: 0, spin: 0 });

/** How far it travels in one full cycle of its gait, at a walk and at a run. */
export const CYCLE: Record<Gait, readonly [number, number]> = { trot: [0.36, 0.66], waddle: [0.27, 0.4], hop: [0.44, 0.62], scurry: [0.2, 0.3], amble: [0.36, 0.62], stride: [0.34, 0.52], glide: [0.5, 0.7] };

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
  } else if (gait === "amble") {
    // Stood on four legs the whole time: diagonal pairs at a walk, a bound at a run, the back level throughout.
    const f = 0.38 + 0.25 * run;
    const front = [p, p + Math.PI * (1 - run) + 0.5 * run];
    const hind = [p + Math.PI + 0.3 * run, p + Math.PI * run + 0.8 * run];
    m.arms = front.map((q) => ({ swing: (Math.cos(q) * f + Math.max(0, -Math.sin(q)) * 0.2) * a, out: 0 })) as [Arm, Arm];
    m.feet = hind.map((q) => leg(q, (0.07 + 0.05 * run) * a, (0.045 + 0.03 * run) * a)) as [Foot, Foot];
    m.rise = (0.5 - 0.5 * Math.cos(2 * p)) * 0.012 * a * (1 - run);
    m.y = Math.max(0, Math.sin(p - 1.9)) * 0.07 * run;
    m.pitch = Math.sin(p - 0.5) * 0.12 * run * a;
    m.nod = Math.sin(2 * p) * 0.04 * a;
    m.yaw = -Math.cos(p) * 0.05 * a * (1 - run);
    m.roll = -Math.sin(p) * 0.03 * a * (1 - run);
    m.stretch = Math.sin(p - 1.9) * 0.03 * run;
  } else if (gait === "stride") {
    // Upright on two legs, each arm going forward with the other foot, leaning into it as it runs.
    const reach = (0.08 + 0.035 * run) * a;
    const high = (0.05 + 0.03 * run) * a;
    m.feet = [leg(p, reach, high), leg(p + Math.PI, reach, high)];
    const arm = (0.5 + 0.4 * run) * a;
    m.arms = [{ swing: Math.cos(p + Math.PI) * arm, out: 0.06 * a }, { swing: Math.cos(p) * arm, out: 0.06 * a }];
    m.roll = -Math.sin(p) * 0.06 * a;
    m.yaw = -Math.cos(p) * 0.07 * a;
    m.rise = (0.5 - 0.5 * Math.cos(2 * p)) * 0.02 * a;
    m.y = Math.max(0, Math.sin(2 * p - 0.6)) * 0.035 * run;
    m.pitch = (0.05 + 0.15 * run) * a + Math.sin(2 * p) * 0.025 * a;
  } else if (gait === "glide") {
    // No steps: it leans into the way it is going and rides along, rising and settling as it goes.
    m.pitch = (0.1 + 0.07 * run) * a;
    m.roll = Math.sin(p) * 0.05 * a;
    m.y = (0.5 - 0.5 * Math.cos(p)) * 0.022 * a;
    m.stretch = Math.sin(p) * 0.02 * a;
    m.arms = [{ swing: (-0.3 + Math.sin(p) * 0.06) * a, out: 0.1 * a }, { swing: (-0.3 - Math.sin(p) * 0.06) * a, out: 0.1 * a }];
    m.feet = [{ fore: -0.04 * a, lift: 0.012 * a }, { fore: -0.04 * a, lift: 0.012 * a }];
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

/** How long one phrase lasts when it talks with its hands: each phrase has a gesture of its own. */
export const PHRASE = 1.6;

/**
 * Sat at a table with others. `speaking` 1 is its turn: it talks with its hands, a different gesture for each
 * phrase (both open wide, a beat with one hand or the other, a paw raised to make a point), its head keeping time.
 * `speaking` 0 is listening: it leans in, paws low, and nods now and then.
 */
export function chat(t: number, speaking: number, reach: readonly [number, number]): Motion {
  const listen = rest();
  const nodding = Math.max(0, Math.sin(t * 1.9)) ** 8;
  listen.arms = [{ swing: 0.18, out: 0.05 }, { swing: 0.18, out: 0.05 }];
  listen.pitch = 0.07 + nodding * 0.08;
  listen.nod = nodding * 0.3;
  listen.yaw = Math.sin(t * 0.5) * 0.08;
  if (speaking <= 0) return listen;
  const talk = rest();
  const phrase = Math.floor(t / PHRASE);
  const u = (t - phrase * PHRASE) / PHRASE;
  // Each gesture rises and falls over its phrase; the hands keep the rhythm of the words on top.
  const env = Math.sin(Math.PI * u) ** 0.7;
  const words = Math.sin(t * 7.3) * 0.12 + Math.sin(t * 4.1) * 0.06;
  const gesture = ((phrase * 2654435761) >>> 0) % 4;
  const up = Math.min(1.25, reach[0] * 0.75);
  if (gesture === 0) talk.arms = [{ swing: 0.75 * env + words, out: 0.65 * env }, { swing: 0.75 * env - words, out: 0.65 * env }];
  else if (gesture === 1) talk.arms = [{ swing: 0.95 * env + words * 1.6, out: 0.28 }, { swing: 0.25, out: 0.12 }];
  else if (gesture === 2) talk.arms = [{ swing: 0.25, out: 0.12 }, { swing: 0.95 * env + words * 1.6, out: 0.28 }];
  else talk.arms = [{ swing: up * env + words * 0.5, out: 0.12 }, { swing: 0.3 * env, out: 0.2 * env }];
  const side = gesture === 1 ? -1 : gesture === 2 ? 1 : 0;
  talk.yaw = side * 0.14 * env + Math.sin(t * 1.1) * 0.06;
  talk.roll = Math.sin(t * 2.1) * 0.05 + side * 0.04 * env;
  talk.pitch = -0.03;
  talk.nod = words * 0.6;
  talk.rise = Math.abs(words) * 0.03;
  talk.stretch = 0.03 * env;
  talk.glad = gesture === 0 ? env : 0.3;
  return mix(listen, talk, Math.min(1, speaking));
}

/** How long a round of its game lasts, ending in a little win. */
export const GAME_ROUND = 11.3;

/**
 * Sat at its TV with a pad in both hands: thumbs going, leaning with whatever it is steering on the screen, and
 * at the end of each round its arms go up for a moment, pad and all.
 */
export function pad(t: number, reach: readonly [number, number]): Motion {
  const m = rest();
  const lean = Math.sin(t * 0.9) * Math.sin(t * 0.37 + 1);
  const thumbs = (Math.sin(t * 19) * 0.5 + 0.5) ** 4;
  const other = (Math.sin(t * 23 + 2) * 0.5 + 0.5) ** 4;
  const u = ((t % GAME_ROUND) + GAME_ROUND) % GAME_ROUND / GAME_ROUND;
  const win = u > 0.9 ? Math.sin((Math.PI * (u - 0.9)) / 0.1) : 0;
  // Forearms forward, hands at the chest: the same for every kind, whatever reach it has for the board.
  const hold = Math.min(0.95, reach[0] * 0.7);
  m.arms = [
    { swing: hold + thumbs * 0.07 + lean * 0.08 + win * 1.1, out: -0.24 + lean * 0.05 + win * 0.3 },
    { swing: hold + other * 0.07 - lean * 0.08 + win * 1.1, out: -0.24 - lean * 0.05 + win * 0.3 },
  ];
  m.roll = lean * 0.13;
  m.yaw = lean * 0.1;
  m.pitch = 0.09 * (1 - win) - 0.08 * win;
  m.rise = win * 0.035;
  m.stretch = win * 0.05;
  m.pad = 1;
  m.glad = win > 0.3 ? 1 : 0;
  return m;
}

/**
 * Stood in a phone booth, the receiver held to its ear with its right paw and its head leant into it. `talking` 1
 * is its own line going out: the free paw talks and its head keeps time. 0 is a line coming in: it listens and nods.
 * A bird holds the receiver up with its wing.
 */
export function phone(t: number, talking: number, gait: Gait): Motion {
  const m = rest();
  const words = Math.sin(t * 6.1) * 0.1 + Math.sin(t * 3.7) * 0.06;
  const nodding = Math.max(0, Math.sin(t * 1.7)) ** 6;
  if (gait === "waddle") m.arms = [{ swing: 0.2, out: 1.05 + words * 0.3 * talking }, { swing: 0, out: 0.15 + talking * Math.max(0, Math.sin(t * 2.3)) * 0.5 }];
  else m.arms = [{ swing: 1.62 + words * 0.15 * talking, out: 0.08 }, { swing: 0.18 + talking * (0.4 + Math.sin(t * 2.3) * 0.28), out: 0.1 + talking * 0.18 }];
  m.roll = -0.13;
  m.yaw = Math.sin(t * 0.6) * 0.08 + talking * Math.sin(t * 1.3) * 0.05;
  m.pitch = 0.04 + (1 - talking) * nodding * 0.06;
  m.nod = talking * words * 0.6 + (1 - talking) * nodding * 0.32;
  m.rise = talking * Math.abs(words) * 0.02;
  m.glad = talking > 0.5 && Math.sin(t * 0.8) > 0.4 ? 1 : 0;
  m.phone = 1;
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
  } else if (gait === "hop" || gait === "glide") {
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
    y: l(a.y, b.y), rise: l(a.rise, b.rise), stand: l(a.stand, b.stand), nod: l(a.nod, b.nod), pitch: l(a.pitch, b.pitch), roll: l(a.roll, b.roll), yaw: l(a.yaw, b.yaw), stretch: l(a.stretch, b.stretch), pen: l(a.pen, b.pen), pad: l(a.pad, b.pad), phone: l(a.phone, b.phone), glad: l(a.glad, b.glad), say: l(a.say, b.say), spin: l(a.spin, b.spin),
    arms: [0, 1].map((i) => ({ swing: l(a.arms[i]!.swing, b.arms[i]!.swing), out: l(a.arms[i]!.out, b.arms[i]!.out) })) as [Arm, Arm],
    feet: [0, 1].map((i) => ({ fore: l(a.feet[i]!.fore, b.feet[i]!.fore), lift: l(a.feet[i]!.lift, b.feet[i]!.lift) })) as [Foot, Foot],
  };
}
