// A scribble as card (plan/38-figure-look.md, Scribbles): one line of a round pen that never lifts, cut from card
// with the same strokes letters are, so it takes the figure's line, faces the viewer, trails and tumbles as any
// flat part does. Where the pen goes is plain numbers from a seed, so it runs and tests without a GPU and the same
// document is the same scribble everywhere. The pen changes colour along the line, each colour for its own length.
import type { ShapeSays } from "@egg/schema";
import { rgb } from "./build.ts";
import type { Build, Place } from "./build.ts";
import type { P2 } from "./shapes.ts";
import { stroke } from "./text.ts";

/** Half the pen's width at `bold` 1, in the creature's units: one crayon is as wide on a head as on a limb. */
export const PEN = 0.012;
/** How far each run of the pen stands off the one before: what is drawn later lies over what was drawn first. */
const LIFT = 0.0012;
/** How far past the pen a mitred bend reaches at most: a bend sharper than 50 degrees is round instead (`text.ts`). */
export const REACH = 1 / Math.cos((25 * Math.PI) / 180);
/** Pieces to one oval. */
const FINE = 24;
const TAU = Math.PI * 2;

const rand = (seed: number, i: number, k: number): number => {
  const x = Math.sin(seed * 12.9898 + i * 127.1 + k * 311.7) * 43758.5453;
  return x - Math.floor(x);
};

/** A number from -1 to 1 that changes smoothly along the line: `u` is how far along, `k` which of several. */
function drift(seed: number, u: number, k: number): number {
  const i = Math.floor(u);
  const f = u - i;
  const s = f * f * (3 - 2 * f);
  return (rand(seed, i, k) * (1 - s) + rand(seed, i + 1, k) * s) * 2 - 1;
}

type Says = Required<Pick<ShapeSays, "scribble" | "laps" | "wild" | "seed" | "boil">> & { roll: boolean };

/**
 * Where the pen goes in one picture, as strokes in units of its own: only `sticks` is more than one. `frame` is
 * which picture of `boil`: each is the same scribble drawn again with a hand that is not quite the same.
 */
export function penOf(says: Says, frame: number): P2[][] {
  const { laps: n, wild, seed } = says;
  // What the hand adds of its own: the scribble's wildness, which stays, and the redrawing, which differs a picture.
  const again = says.boil > 1 ? 0.1 + wild * 0.15 : 0;
  const j = (u: number, k: number): number => wild * drift(seed, u, k) + again * drift(seed + 577 + frame * 37, u, k);
  const phase = says.roll ? (TAU * frame) / says.boil : 0;
  const round = (at: (u: number, a: number) => P2): P2[][] => [Array.from({ length: n * FINE + 1 }, (_, i) => at(i / FINE, (TAU * i) / FINE + phase))];
  switch (says.scribble) {
    case "ball":
      return round((u, a) => {
        // An oval about a middle that wanders, turned on from the one before: lines cross the middle as well as round it.
        const turn = u * 1.92 + 0.8 * j(u * 0.7, 1);
        const [w, h] = [1 + 0.25 * j(u, 2), 0.62 * (1 + 0.45 * j(u, 3))];
        const [x, y] = [w * Math.cos(a), h * Math.sin(a)];
        const [c, s] = [Math.cos(turn), Math.sin(turn)];
        return [0.3 * Math.cos(turn * 1.7 + 1) + 0.15 * j(u * 0.6, 4) + x * c - y * s, 0.3 * Math.sin(turn * 1.3) + 0.15 * j(u * 0.6, 5) + x * s + y * c];
      });
    case "twister":
      return round((u, a) => {
        const t = u / n;
        const wide = (0.1 + 0.9 * t ** 0.9) * (1 + 0.28 * j(u, 1));
        const lean = t * (0.22 * Math.sin(t * 3.4 + seed) + 0.3 * j(u * 0.5, 2));
        return [lean + wide * Math.cos(a), t * 2 - 1 + (1.5 / n) * (1 + 0.3 * j(u, 3)) * Math.sin(a)];
      });
    case "spiral":
      return round((u, a) => {
        const r = (u / n) * (1 + 0.14 * j(u, 1));
        return [r * Math.cos(a), r * Math.sin(a)];
      });
    case "wave":
      return round((u, a) => [u, 0.5 * Math.sin(a) * (1 + 0.45 * j(u, 1)) + 0.3 * j(u * 0.5, 2)]);
    case "hatch":
      return [Array.from({ length: n + 1 }, (_, k) => [(k % 2 ? 1 : -1) * (1 - 0.55 * Math.abs(j(k, 1))), 1 - (2 * k) / n + (0.7 / n) * j(k, 2)] as P2)];
    case "sticks":
      return Array.from({ length: n }, (_, k) => {
        const foot = (rand(seed, k, 1) * 2 - 1) * 0.9 + 0.2 * j(k, 5);
        const short = (i: number) => (0.08 + 0.5 * wild) * rand(seed, k, i) + 0.06 * Math.abs(j(k, i + 4));
        return [[foot, -1 + short(3)], [foot + (0.25 + 0.75 * wild) * (rand(seed, k, 2) * 2 - 1) * 0.8 + 0.2 * j(k, 6), 1 - short(4)]] as P2[];
      });
    default:
      // Ovals one after another, each wider than the step to the next, so each lies over the last.
      return round((u, a) => [u + 1.15 * (1 + 0.35 * j(u, 1)) * Math.cos(a), 0.5 * j(u * 0.5, 3) + 1.6 * (1 + 0.4 * j(u, 2)) * Math.sin(a)]);
  }
}

const full = (says: ShapeSays): Says => ({ scribble: says.scribble ?? "loops", laps: says.laps ?? 7, wild: says.wild ?? 0.5, seed: says.seed ?? 0, boil: says.boil ?? 1, roll: says.roll === true });

/** How many pictures a scribble is drawn as. */
export const pictures = (says: ShapeSays): number => Math.max(1, says.boil ?? 1);

/** Every picture of a scribble, fitted into `w` by `h` with room for the pen: nothing jumps between pictures. */
export function fitted(size: readonly [number, number], says: ShapeSays): { pen: number; pictures: P2[][][] } {
  const all = Array.from({ length: pictures(says) }, (_, frame) => penOf(full(says), frame));
  const pen = Math.min(PEN * (says.bold ?? 1), size[0] / 2 / REACH, size[1] / 2 / REACH);
  const points = all.flat(2);
  const span = (axis: 0 | 1): [number, number] => {
    const [lo, hi] = [Math.min(...points.map((p) => p[axis])), Math.max(...points.map((p) => p[axis]))];
    // A line with no width of its own (one upright stick) is set in the middle.
    return [(lo + hi) / 2, hi - lo > 1e-6 ? (size[axis] - pen * 2 * REACH) / (hi - lo) : 0];
  };
  const [[mx, kx], [my, ky]] = [span(0), span(1)];
  return { pen, pictures: all.map((strokes) => strokes.map((s) => s.map(([x, y]) => [(x - mx) * kx, (y - my) * ky] as P2))) };
}

/**
 * Where the pen changes colour along one unbroken line of `count` points: the first point of each run, the last
 * run ending at the line's end. Runs are of different lengths, and never fewer than the pens there are to show.
 */
export function runsOf(count: number, pens: number, laps: number, seed: number): number[] {
  const most = Math.max(1, count - 1);
  const runs = Math.min(most, pens <= 1 ? 1 : Math.max(pens, Math.round(laps * 0.8)));
  const share = Array.from({ length: runs }, (_, i) => 0.35 + 1.3 * rand(seed, i, 9));
  const whole = share.reduce((a, b) => a + b, 0);
  const starts: number[] = [];
  let upTo = 0;
  share.forEach((s, i) => {
    // Each run has a piece of the line at least, and leaves one for each run after it.
    starts.push(Math.min(most - (runs - i), Math.max(i ? starts[i - 1]! + 1 : 0, Math.round((upTo / whole) * most))));
    upTo += s;
  });
  return starts;
}

/** How many runs of one colour the pen makes: one a stroke for `sticks`, else as `runsOf` cuts the line. */
const runs = (says: ShapeSays): number => {
  const [laps, pens] = [says.laps ?? 7, says.pens?.length ?? 1];
  return says.scribble === "sticks" ? laps : pens <= 1 ? 1 : Math.max(pens, Math.round(laps * 0.8));
};

/** How far the last run of a scribble stands off its card: what is drawn on it goes over that. */
export const rise = (says: ShapeSays): number => (says.scribble ? runs(says) * LIFT : 0);

/** One picture of a scribble as card. `frame` is which of its pictures. */
export function scribbled(b: Build, size: readonly [number, number], says: ShapeSays, frame: number, thick: number, colour: string, place: Place): void {
  const { pen, pictures: all } = fitted(size, says);
  const strokes = all[frame] ?? all[0]!;
  const pens = (says.pens?.length ? says.pens : [colour]).map(rgb);
  const lifted = (k: number): Place => ({ ...place, z: place.z + k * LIFT });
  if (strokes.length > 1) {
    strokes.forEach((points, k) => stroke(b, points, pen, 10, thick, lifted(k), pens[k % pens.length]!));
    return;
  }
  const points = strokes[0]!;
  const starts = runsOf(points.length, pens.length, says.laps ?? 7, says.seed ?? 0);
  starts.forEach((from, k) => stroke(b, points.slice(from, (starts[k + 1] ?? points.length - 1) + 1), pen, 10, thick, lifted(k), pens[k % pens.length]!));
}
