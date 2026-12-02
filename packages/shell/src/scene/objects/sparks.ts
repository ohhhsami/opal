// The bits that come off a hatchling's work (plan/22-room-life.md). At the board, short dashes, small squares and
// plus signs flick off the tip of its pen while it writes, to its own side of the pen and under the lines. At its
// TV, pixel squares rise from the buttons of its pad and out of the console, a pulse for each press of a thumb.
// Each bit is a function of the time and of who makes it: seeded, with nothing kept from frame to frame and
// nothing made per frame. Plain numbers, so it is tested without a GPU. `WorkSparks.tsx` draws what this says.
import { BOARD_PAD, BOARD_ROWS, ROOM_PITCH } from "../../engine/constants.ts";
import { TV } from "../../life/layout.ts";
import { knobAt, nibAt, penDown, ROOM_SIZE, thumbBeat, THUMBS } from "./sparkHands.ts";
import type { Build, Point, Stand } from "./sparkHands.ts";

/** The most bits the whole room ever shows. */
export const BUDGET = 256;
/** The places one at work has for bits: at the board, and at its TV from the pad and from the console. */
export const SLOTS = { pen: 30, pad: 8, console: 16 } as const;
export const DASH = 0, SQUARE = 1, PLUS = 2;
/** The longest a bit lasts, in seconds. */
export const LONGEST = 1.3;
/** The console on its cabinet and the lower edge of the TV's picture, from where the TV stands (Tv.tsx). */
export const CONSOLE = { y: 0.635, z: 0.14, half: 0.13 };
export const PICTURE = { y: 0.72, z: 0.1, half: TV.w / 2 + 0.05 };

/**
 * One at work. `phase` and `speed` are its own clock against the scene's, the one its body moves by. `since` and
 * `until` are when its work began and ended, in the scene's seconds. `board` is the board it writes on and how
 * many lines that shows; `tv` where its TV stands. `tints` are three colours, as the renderer takes them.
 */
export type Emitter = {
  kind: "pen" | "pad";
  seed: number;
  phase: number;
  speed: number;
  since: number;
  until: number;
  build: Build;
  stand: Stand;
  board: { x: number; y: number; z: number; w: number; h: number; lines: number };
  tv: { x: number; z: number };
  tints: number[];
};
/** One bit: where, how big, how much of it shows, which shape, how it is turned, and which of its maker's colours. */
export type Spark = { x: number; y: number; z: number; size: number; alpha: number; shape: number; turn: number; tint: number };
export const spark = (): Spark => ({ x: 0, y: 0, z: 0, size: 0, alpha: 0, shape: SQUARE, turn: 0, tint: 0 });

const TAU = Math.PI * 2;
const UP = [Math.cos(ROOM_PITCH), -Math.sin(ROOM_PITCH)] as const;
const OFF = [Math.sin(ROOM_PITCH), Math.cos(ROOM_PITCH)] as const;
const smooth = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
/** A number from 0 up to 1 that follows from three whole numbers and nothing else. */
export function rnd(a: number, b: number, c: number): number {
  let x = Math.imul(a | 0, 0x9e3779b1) ^ Math.imul((b | 0) + 0x7f4a7c15, 0x85ebca6b) ^ Math.imul((c | 0) + 0x165667b1, 0xc2b2ae35);
  x = Math.imul(x ^ (x >>> 15), 0x2c1b3c6d);
  x = Math.imul(x ^ (x >>> 12), 0x297a2d39);
  return ((x ^ (x >>> 15)) >>> 0) / 4294967296;
}

/** How much of its bits each keeps when `n` are at work at once, so a busy room stays calm. */
export const shareFor = (n: number): number => Math.min(1, Math.max(0.36, 2.4 / Math.max(1, n)));

/** How high up the board's face the lowest line it shows ends, from the face's middle. Bits keep under it. */
export function underLines(board: { h: number; lines: number }): number {
  const lines = Math.min(BOARD_ROWS, Math.max(0, board.lines));
  return board.h / 2 - (lines ? board.h * (BOARD_PAD + (lines * (1 - 2 * BOARD_PAD)) / BOARD_ROWS) : 0.02);
}

/** How high a bit at depth `z` may rise in front of a TV before it would come between the eye and the picture. */
export function underPicture(tv: { z: number }, eye: { y: number; z: number }, z: number): number {
  return eye.y + ((PICTURE.y - eye.y) * (eye.z - z)) / (eye.z - (tv.z + PICTURE.z));
}

/** How far over the pen a bit may rise on a board whose lines come down to it: about one line's height. */
export const OVER = 0.1;

const at: Point = { x: 0, y: 0, z: 0 };

/** A bit off the pen: where slot `i` has got to at its maker's own time `t`. False when it has none out. */
function penSpark(e: Emitter, i: number, t: number, since: number, until: number, share: number, o: Spark): boolean {
  const key = e.seed + i * 7919;
  const every = 0.6 + 0.4 * rnd(key, 0, 1);
  const first = every * rnd(key, 0, 2);
  const n = Math.floor((t - first) / every);
  const born = first + n * every;
  const age = t - born;
  const life = Math.min(every, 0.42 + 0.36 * rnd(key, n, 3));
  if (age >= life || born < since || born >= until) return false;
  // Only off a pen that is on the board, and on the strokes of its letters, so they come in small flurries.
  if (!penDown(born) || Math.sin(born * 17) < -0.15 || rnd(key, n, 4) >= share) return false;
  nibAt(e.build, e.stand, born, at);
  const b = e.board;
  // On the board's face: across it, up it, and off it toward you.
  let u = at.x - b.x;
  let v = (at.y - b.y) * UP[0] + (at.z - b.z) * UP[1];
  // Under the lowest line, or where the pen is up among the lines, a little over the pen and no more.
  const top = Math.max(underLines(b), v + OVER);
  const room = Math.min(1, Math.max(0, (top - v - OVER) / 0.16));
  // With no room over the pen they come off the face toward you, to show before the paw and not behind it.
  const d = Math.max(0.03, (at.y - b.y) * OFF[0] + (at.z - b.z) * OFF[1]) + 0.05 * age + 0.14 * (1 - room) * (1 - Math.exp(-age / 0.16));
  // It flicks up off the tip and away from the body, so a wide body does not hide what its own pen throws; with no
  // room under the lines, straight out that way.
  const side = e.stand.x < at.x ? 1 : -1;
  const lean = 0.7 - 1.05 * room + (1 + 0.4 * room) * rnd(key, n, 5);
  const gone = (0.06 + (0.07 + 0.07 * room) * rnd(key, n, 6)) * (1 - Math.exp(-age / 0.16));
  u += side * Math.sin(lean) * gone;
  v += Math.cos(lean) * gone + 0.03 * age;
  const kind = rnd(key, n, 7);
  const big = rnd(key, n, 8);
  o.shape = kind < 0.45 ? DASH : kind < 0.75 ? SQUARE : PLUS;
  o.size = (o.shape === DASH ? 0.062 + 0.02 * big : o.shape === SQUARE ? 0.028 + 0.01 * big : 0.05 + 0.016 * big) * (1 - (0.3 * age) / life);
  o.turn = o.shape === DASH ? Math.atan2(Math.cos(lean), side * Math.sin(lean)) : 0;
  // Over the face it fades out before it would reach the lowest line. Past the board's edge there is nothing to cover.
  const clear = 1 - (1 - smooth(b.w / 2, b.w / 2 + 0.05, Math.abs(u))) * smooth(top - 0.05, top - 0.008, v + o.size / 2);
  o.alpha = Math.min(1, age / 0.05) * (1 - smooth(0.5, 1, age / life)) * clear;
  const hue = rnd(key, n, 9);
  o.tint = hue < 0.45 ? 0 : hue < 0.75 ? 1 : 2;
  o.x = b.x + u;
  o.y = b.y + v * UP[0] + d * OFF[0];
  o.z = b.z + v * UP[1] + d * OFF[1];
  return o.alpha > 0.01;
}

/** How many beats of a thumb apart one slot's bits are. */
const BEATS = 3;
/** The height of one step of a pixel that climbs beside the set. */
const STEP = 0.03;

/**
 * A pixel off the pad or out of the console. The first slots are the pad's, the rest the console's; an even slot
 * keeps time with the right thumb and an odd one with the left, and each is born as that thumb comes down.
 */
function padSpark(e: Emitter, i: number, t: number, since: number, until: number, share: number, eye: { y: number; z: number }, o: Spark): boolean {
  const thumb = (i & 1) as 0 | 1;
  const key = e.seed + i * 7919;
  const beat = TAU / THUMBS[thumb][0];
  const fromPad = i < SLOTS.pad;
  // The console answers a moment after the thumb.
  const late = fromPad ? 0 : 0.07;
  const latest = thumbBeat(t - late, thumb);
  const count = Math.round((latest - thumbBeat(0, thumb)) / beat);
  const back = (((count - (i >> 1)) % BEATS) + BEATS) % BEATS;
  const n = count - back;
  const pressed = latest - back * beat;
  const born = pressed + late;
  const age = t - born;
  const life = Math.min(BEATS * beat - 0.03, fromPad ? 0.55 + 0.4 * rnd(key, n, 3) : 0.6 + 0.65 * rnd(key, n, 3));
  if (age >= life || born < since || born >= until || rnd(key, n, 4) >= share) return false;
  const lane = Math.floor(rnd(key, n, 5) * 3);
  o.shape = SQUARE;
  o.turn = 0;
  o.size = (rnd(key, n, 8) < 0.4 ? 0.066 : 0.05) * (fromPad ? 0.9 : 1) * (1 - (0.55 * age) / life);
  if (fromPad) {
    knobAt(e.build, e.stand, pressed, thumb, at);
    // Out from the button past that side of the body, which is between you and the pad, and up, in one of three lanes.
    const side = at.x < e.stand.x ? -1 : 1;
    o.x = at.x + side * (0.36 * e.build.h * ROOM_SIZE + 0.022 * lane) * (1 - Math.exp(-age / 0.15));
    o.y = at.y + (0.3 + 0.1 * rnd(key, n, 6)) * age * (1 - 0.3 * age);
    o.z = at.z;
  } else {
    // Out of the console's end, along the cabinet, then up beside the set, clear of the picture.
    // From the end on the side of the thumb that pressed.
    const side = (thumb === 0 ? 1 : -1) * (Math.cos(e.stand.heading) < 0 ? -1 : 1);
    const from = CONSOLE.half * (0.3 + 0.7 * rnd(key, n, 6));
    const to = PICTURE.half + 0.035 + 0.02 * lane;
    o.x = e.tv.x + side * (from + (to - from) * (1 - Math.exp(-age / 0.1)));
    // It climbs a pixel at a time, as a thing on a screen does.
    o.y = CONSOLE.y + STEP * Math.floor(((0.4 + 0.1 * rnd(key, n, 7)) * Math.max(0, age - 0.18) ** 1.15) / STEP);
    o.z = e.tv.z + CONSOLE.z;
  }
  // In front of the picture it fades out before it would come between you and it. Beside the set it is free.
  const clear = 1 - (1 - smooth(PICTURE.half - 0.03, PICTURE.half, Math.abs(o.x - e.tv.x))) * smooth(-0.07, -0.02, o.y + o.size / 2 - underPicture(e.tv, eye, o.z));
  o.alpha = Math.min(1, age / 0.04) * (1 - smooth(0.7, 1, age / life)) * clear;
  const hue = rnd(key, n, 9);
  o.tint = hue < 0.45 ? 0 : hue < 0.75 ? 1 : 2;
  return o.alpha > 0.01;
}

/** Slot `i` of one at work, at the scene's time. `eye` is where the room is seen from. False when it has no bit out. */
export function sparkAt(e: Emitter, i: number, time: number, share: number, eye: { y: number; z: number }, o: Spark): boolean {
  const t = (time + e.phase) * e.speed;
  const since = (e.since + e.phase) * e.speed;
  const until = (e.until + e.phase) * e.speed;
  return e.kind === "pen" ? penSpark(e, i, t, since, until, share, o) : padSpark(e, i, t, since, until, share, eye, o);
}

/** What the renderer is given: each bit's place and size, its colour and how much shows, its shape and turn. */
export type Buffers = { place: Float32Array; paint: Float32Array; form: Float32Array };
export const buffers = (): Buffers => ({ place: new Float32Array(BUDGET * 4), paint: new Float32Array(BUDGET * 4), form: new Float32Array(BUDGET * 2) });

const one = spark();

/** Every bit out now, written to the front of `out`. `fold` shrinks them away as the room is left. Returns how many. */
export function fill(emitters: readonly Emitter[], time: number, share: number, eye: { y: number; z: number }, fold: number, out: Buffers): number {
  let n = 0;
  for (let k = 0; k < emitters.length; k++) {
    const e = emitters[k]!;
    const slots = e.kind === "pen" ? SLOTS.pen : SLOTS.pad + SLOTS.console;
    for (let i = 0; i < slots && n < BUDGET; i++) {
      if (!sparkAt(e, i, time, share, eye, one)) continue;
      out.place[n * 4] = one.x;
      out.place[n * 4 + 1] = one.y;
      out.place[n * 4 + 2] = one.z;
      out.place[n * 4 + 3] = one.size * fold;
      out.paint[n * 4] = e.tints[one.tint * 3]!;
      out.paint[n * 4 + 1] = e.tints[one.tint * 3 + 1]!;
      out.paint[n * 4 + 2] = e.tints[one.tint * 3 + 2]!;
      out.paint[n * 4 + 3] = one.alpha * fold;
      out.form[n * 2] = one.shape;
      out.form[n * 2 + 1] = one.turn;
      n++;
    }
  }
  return n;
}
