// Where a hatchling's pen tip and the buttons of its pad are in the room, worked out from where it stands, how
// it is built and what its arms do at the board and at its TV (pets/motion.ts, put on the limbs by pets/pet.ts).
// The bits that come off its work start here (sparks.ts). Plain numbers that write into what they are given, so
// nothing is made per frame and it is tested without a GPU. The test holds these numbers to motion.ts and the rig.
import { GAME_ROUND, ROUND } from "./pets/motion.ts";

export type V3 = readonly [number, number, number];
/**
 * What of a body places its hands, in the sculpt's units (about one tall): how tall it stands, its shoulder and
 * paw, how it holds an arm up to write, how it leans and hangs, and whether it is a bird, which holds the pad out.
 */
export type Build = { h: number; pivot: V3; tip: V3; reach: readonly [number, number]; lean: number; hover: number; waddle: boolean };
/** Where it stands: on the floor or its step, and which way it faces. */
export type Stand = { x: number; y: number; z: number; heading: number };
export type Point = { x: number; y: number; z: number };

/** What a form says of where its hands are, for one that stands `h` tall. */
export function buildOf(form: { arms: { pivot: V3; tip: V3; reach?: readonly [number, number] }; gait: string; tune?: { lean: number; hover: number } }, h: number): Build {
  return { h, pivot: form.arms.pivot, tip: form.arms.tip, reach: form.arms.reach ?? [1.5, 0.8], lean: form.tune?.lean ?? 0, hover: form.tune?.hover ?? 0, waddle: form.gait === "waddle" };
}

/** The height of the hips, as the rig has it. */
export const HIP = 0.12;
/** How big a hatchling is drawn in the room, against how tall its form stands. */
export const ROOM_SIZE = 0.88;
/** How far along the pen its tip is from the paw: the nib's place on the pen, at the size the pen is held. */
export const NIB = 0.17 * 1.3;
/** A button of the pad, from the pad's middle: to either side, up and back, as the pad is tilted to the face. */
export const KNOB = [0.05, 0.03 * Math.cos(0.55) + 0.012 * Math.sin(0.55), -0.03 * Math.sin(0.55) + 0.012 * Math.cos(0.55)] as const;
/** How fast each thumb goes, and where in its beat it starts: right, then left. */
export const THUMBS = [[19, 0], [23, 2]] as const;

const TAU = Math.PI * 2;
const smooth = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** How the body and both arms are held: right first, then left. */
export type Hold = { swing: [number, number]; out: [number, number]; pitch: number; roll: number; yaw: number; rise: number; stretch: number };
export const hold = (): Hold => ({ swing: [0, 0], out: [0, 0], pitch: 0, roll: 0, yaw: 0, rise: 0, stretch: 0 });

/** How far into writing it is at its own time `t`: 1 with the pen on the board, 0 stood back from it. */
export function writing(t: number): number {
  const u = ((t % ROUND) + ROUND) % ROUND;
  return 1 - smooth(5.6, 6.1, u) + smooth(ROUND - 0.5, ROUND, u);
}

/** True while the pen is on the board and a line is going out, not on its way back to start the next. */
export function penDown(t: number): boolean {
  const u = ((t % ROUND) + ROUND) % ROUND;
  return u < 5.55 && (u % 1.4) / 1.4 < 0.8;
}

/** At the board at its own time `t`: the same hold as `desk` gives. */
export function deskHold(t: number, reach: readonly [number, number], o: Hold): Hold {
  const u = ((t % ROUND) + ROUND) % ROUND;
  const w = writing(t);
  const back = 1 - w;
  const look = smooth(6.2, 6.7, u) * (1 - smooth(7.6, 8.1, u));
  const nod = u > 8.1 && u < 9.1 ? Math.sin((u - 8.1) * TAU * 2) : 0;
  const line = (u % 1.4) / 1.4;
  const along = line < 0.82 ? line / 0.82 : 1 - smooth(0.82, 1, line);
  const letters = Math.sin(t * 17) * 0.07 + Math.sin(t * 11.3) * 0.04;
  o.swing[1] = reach[0] * (0.45 + 0.55 * w) + letters * w + nod * 0.05;
  o.out[1] = reach[1] * (0.25 + w * (0.3 + 0.45 * along)) + Math.cos(t * 17) * 0.03 * w;
  o.swing[0] = 0.12 * w;
  o.out[0] = 0.1 * back;
  o.pitch = 0.07 * w - 0.07 * back + nod * 0.07;
  o.roll = 0.03 * Math.sin(t * 1.3) * w + 0.11 * back * (1 - look);
  o.yaw = (along - 0.5) * -0.16 * w - 1.25 * look;
  o.rise = Math.abs(letters) * 0.05 * w + Math.max(0, nod) * 0.012;
  o.stretch = 0.035 * w + nod * 0.02;
  return o;
}

/** At its TV at its own time `t`: the same hold as `pad` gives. */
export function padHold(t: number, reach: readonly [number, number], o: Hold): Hold {
  const lean = Math.sin(t * 0.9) * Math.sin(t * 0.37 + 1);
  const thumbs = (Math.sin(t * THUMBS[0][0] + THUMBS[0][1]) * 0.5 + 0.5) ** 4;
  const other = (Math.sin(t * THUMBS[1][0] + THUMBS[1][1]) * 0.5 + 0.5) ** 4;
  const u = (((t % GAME_ROUND) + GAME_ROUND) % GAME_ROUND) / GAME_ROUND;
  const win = u > 0.9 ? Math.sin((Math.PI * (u - 0.9)) / 0.1) : 0;
  const up = Math.min(0.95, reach[0] * 0.7);
  o.swing[0] = up + thumbs * 0.07 + lean * 0.08 + win * 1.1;
  o.out[0] = -0.24 + lean * 0.05 + win * 0.3;
  o.swing[1] = up + other * 0.07 - lean * 0.08 + win * 1.1;
  o.out[1] = -0.24 - lean * 0.05 + win * 0.3;
  o.roll = lean * 0.13;
  o.yaw = lean * 0.1;
  o.pitch = 0.09 * (1 - win) - 0.08 * win;
  o.rise = win * 0.035;
  o.stretch = win * 0.05;
  return o;
}

/** The latest moment a thumb came down at or before `t`: 0 the right thumb, 1 the left. */
export function thumbBeat(t: number, thumb: 0 | 1): number {
  const [rate, start] = THUMBS[thumb];
  const first = (Math.PI / 2 - start) / rate;
  return first + Math.floor((t - first) / (TAU / rate)) * (TAU / rate);
}

/** A point on an arm (`side` 1 the right, -1 the left), given from its shoulder, to where it is on the trunk. */
function onTrunk(px: number, py: number, pz: number, side: number, h: Hold, b: Build, o: Point): Point {
  const k = side > 0 ? 0 : 1;
  const out = side * h.out[k]!;
  const x = px * Math.cos(out) - py * Math.sin(out);
  const y = px * Math.sin(out) + py * Math.cos(out);
  const sw = -h.swing[k]!;
  o.x = x + side * b.pivot[0];
  o.y = y * Math.cos(sw) - pz * Math.sin(sw) + b.pivot[1];
  o.z = y * Math.sin(sw) + pz * Math.cos(sw) + b.pivot[2];
  return o;
}

/** A point on the trunk to where it is in the room: through the hips, the body's own turn and size, and where it stands. */
function toRoom(p: Point, h: Hold, b: Build, s: Stand): Point {
  const y0 = p.y - HIP;
  const x1 = p.x * Math.cos(h.roll) - y0 * Math.sin(h.roll);
  const y1 = p.x * Math.sin(h.roll) + y0 * Math.cos(h.roll);
  const tip = h.pitch + b.lean;
  const y2 = y1 * Math.cos(tip) - p.z * Math.sin(tip) + HIP + h.rise;
  const z2 = y1 * Math.sin(tip) + p.z * Math.cos(tip);
  // A body that stretches up draws in at the sides.
  const tall = 1 + h.stretch;
  const wide = Math.sqrt(2 - tall);
  const x3 = x1 * wide * Math.cos(h.yaw) + z2 * wide * Math.sin(h.yaw);
  const z3 = -x1 * wide * Math.sin(h.yaw) + z2 * wide * Math.cos(h.yaw);
  const k = b.h * ROOM_SIZE;
  const x4 = x3 * k, y4 = (y2 * tall + b.hover) * k, z4 = z3 * k;
  p.x = s.x + x4 * Math.cos(s.heading) + z4 * Math.sin(s.heading);
  p.y = s.y + y4;
  p.z = s.z - x4 * Math.sin(s.heading) + z4 * Math.cos(s.heading);
  return p;
}

const scratch = hold();

/** Where the tip of its pen is in the room at its own time `t`: the pen is in its left paw and points the way the arm does. */
export function nibAt(b: Build, s: Stand, t: number, o: Point): Point {
  const h = deskHold(t, b.reach, scratch);
  const ax = -(b.tip[0] - b.pivot[0]), ay = b.tip[1] - b.pivot[1], az = b.tip[2] - b.pivot[2];
  const far = 1 + NIB / (Math.hypot(ax, ay, az) || 1);
  return toRoom(onTrunk(ax * far, ay * far, az * far, -1, h, b, o), h, b, s);
}

/** Where a button of its pad is in the room at its own time `t`: `thumb` 0 under the right thumb, 1 under the left. */
export function knobAt(b: Build, s: Stand, t: number, thumb: 0 | 1, o: Point): Point {
  const h = padHold(t, b.reach, scratch);
  // The pad lies between the hands as they are, and never inside the body.
  const dy = b.tip[1] - b.pivot[1], dz = b.tip[2] - b.pivot[2];
  onTrunk(0, dy, dz, 1, h, b, o);
  let y = o.y / 2, z = o.z / 2;
  onTrunk(0, dy, dz, -1, h, b, o);
  y += o.y / 2;
  z += o.z / 2;
  o.x = thumb === 0 ? KNOB[0] : -KNOB[0];
  o.y = (b.waddle ? b.pivot[1] - 0.15 : y) + KNOB[1];
  o.z = Math.max(z, b.waddle ? 0.42 : b.pivot[2] + 0.14) + 0.02 + KNOB[2];
  return toRoom(o, h, b, s);
}
