// A creature's cursor, fitted from a picture of it (plan/17-conversation.md, the cursor). The picture is the
// creature seen from the front; out come the cursor's balls: ones that fill its outline, ears and limbs included,
// then smaller ones laid over them wherever the colour differs, so a belly or a mask shows. Its eyes are its own
// where it says where they are, and otherwise looked for in the picture (eyes.ts). Nothing here knows what the
// creature is made of, so one made tomorrow is fitted the same way. No DOM: tested.
import { findEyes, type Eyes } from "./eyes.ts";
import { BALLS } from "./shapes.ts";

/** How sharply a fitted creature's colours meet, as the cursor's shader draws them (gl.ts). */
export const CRISP = 2.5;

/** `rgba` is `size` by `size` pixels, top row first. `eyes` is where its eyes are, in the picture's own units: `span` across, y up from a floor `floor` above the bottom edge. */
export type Picture = { rgba: ArrayLike<number>; size: number; span: number; floor: number; eyes: { x: number; y: number; r: number } | null };
/** x, y and radius in the cursor's square (y down), a colour, whether it is laid over the rest with an edge of its own, and whether it moves with the head. */
export type FitBall = { x: number; y: number; r: number; c: string; over?: boolean; move?: "head" };
/** The first ball is where the face is. `eye` is where an eye sits on it and how big it is, in that ball's radii, or null with none to draw. */
export type Fit = { balls: FitBall[]; eye: readonly [number, number, number] | null };

/** How tall and wide a creature is as a cursor at most, and where its feet are, in the cursor's square. */
const TALL = 1.9, WIDE = 1.7, FOOT = 0.92;
/** No more patches than this, so the outline is never short of balls. */
const PATCHES = 10;
/** An eye is never smaller than this in the cursor's square, since it has to be seen at the size of a cursor, and never bigger than `BIG`. */
const EYE = 0.062, BIG = 0.09;
/** A pixel that is no colour to match: nothing there, or an eye, which is drawn and not fitted. */
const NONE = 255, SPARED = 254;

const hex = (c: readonly number[]): string => `#${c.map((v) => Math.round(Math.min(255, Math.max(0, v))).toString(16).padStart(2, "0")).join("")}`;

/** How far each pixel of `on` is from the nearest pixel that is not, in pixels. */
export function depth(on: Uint8Array, n: number): Float32Array {
  const d = new Float32Array(n * n);
  const at = (x: number, y: number): number => (x < 0 || y < 0 || x >= n || y >= n ? 0 : d[y * n + x]!);
  for (let i = 0; i < n * n; i++) d[i] = on[i] ? 1e6 : 0;
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const i = y * n + x;
    if (d[i]) d[i] = Math.min(d[i]!, at(x - 1, y) + 1, at(x, y - 1) + 1, at(x - 1, y - 1) + 1.414, at(x + 1, y - 1) + 1.414);
  }
  for (let y = n - 1; y >= 0; y--) for (let x = n - 1; x >= 0; x--) {
    const i = y * n + x;
    if (d[i]) d[i] = Math.min(d[i]!, at(x + 1, y) + 1, at(x, y + 1) + 1, at(x + 1, y + 1) + 1.414, at(x - 1, y + 1) + 1.414);
  }
  return d;
}

/** The few colours a picture is made of, and which of them each pixel is. */
export function colours(rgba: ArrayLike<number>, on: Uint8Array, n: number): { list: number[][]; of: Uint8Array } {
  const bins = new Map<number, [number, number, number, number]>();
  let all = 0;
  for (let i = 0; i < n * n; i++) {
    if (!on[i]) continue;
    all++;
    const r = rgba[i * 4]!, g = rgba[i * 4 + 1]!, b = rgba[i * 4 + 2]!;
    const key = (Math.round(r / 40) << 8) | (Math.round(g / 40) << 4) | Math.round(b / 40);
    const bin = bins.get(key) ?? [0, 0, 0, 0];
    bin[0] += r; bin[1] += g; bin[2] += b; bin[3]++;
    bins.set(key, bin);
  }
  // A colour close to one there is more of is a shade of it, and is that colour.
  const list: number[][] = [];
  for (const b of [...bins.values()].sort((a, b) => b[3] - a[3])) {
    const c = [b[0] / b[3], b[1] / b[3], b[2] / b[3]];
    if (list.length && (b[3] / all < 0.012 || list.length >= 8)) break;
    if (!list.some((o) => Math.hypot(o[0]! - c[0]!, o[1]! - c[1]!, o[2]! - c[2]!) < 46)) list.push(c);
  }
  const of = new Uint8Array(n * n).fill(NONE);
  for (let i = 0; i < n * n; i++) {
    if (!on[i]) continue;
    let best = 0, least = Infinity;
    list.forEach((c, k) => { const e = (rgba[i * 4]! - c[0]!) ** 2 + (rgba[i * 4 + 1]! - c[1]!) ** 2 + (rgba[i * 4 + 2]! - c[2]!) ** 2; if (e < least) { least = e; best = k; } });
    of[i] = best;
  }
  return { list, of };
}

type Disc = { x: number; y: number; r: number; k: number; over: boolean };

/** The disc that lies wholly inside `deep` and takes in the most pixels `want` still asks for, or null when none takes in `least`. `fresh` is how much of a disc has to be asked for, 0 to 1: a sliver beside what is covered waits behind a foot or an ear. */
function best(deep: Float32Array, want: Uint8Array, n: number, small: number, least: number, fresh = 0): { x: number; y: number; r: number; got: number } | null {
  let out: { x: number; y: number; r: number; got: number } | null = null;
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const r = deep[y * n + x]! - 0.5;
    if (r < small) continue;
    // No disc takes in more than it holds: one too small to beat the best so far is not counted.
    if (out && Math.PI * (r + 1) * (r + 1) <= out.got) continue;
    let got = 0;
    const reach = Math.ceil(r);
    for (let v = Math.max(0, y - reach); v <= Math.min(n - 1, y + reach); v++) for (let u = Math.max(0, x - reach); u <= Math.min(n - 1, x + reach); u++) {
      if (want[v * n + u] && (u - x) * (u - x) + (v - y) * (v - y) <= r * r + 0.5) got++;
    }
    if (got >= least && got >= fresh * Math.PI * r * r && (!out || got > out.got)) out = { x, y, r, got };
  }
  return out;
}

/** Which colour shows at each pixel under the discs so far, as the cursor's shader would blend them (NONE under none). */
function shown(discs: Disc[], n: number): Uint8Array {
  const out = new Uint8Array(n * n).fill(NONE);
  const top = new Float32Array(n * n);
  for (const d of discs) {
    const R2 = d.r * d.r * 3, reach = Math.ceil(Math.sqrt(R2));
    for (let v = Math.max(0, Math.round(d.y) - reach); v <= Math.min(n - 1, Math.round(d.y) + reach); v++) for (let u = Math.max(0, Math.round(d.x) - reach); u <= Math.min(n - 1, Math.round(d.x) + reach); u++) {
      const a = 1 - ((u - d.x) ** 2 + (v - d.y) ** 2) / R2;
      if (a <= 0) continue;
      // One laid over the rest shows inside its own edge, the later over the earlier.
      if (d.over) { if ((u - d.x) ** 2 + (v - d.y) ** 2 <= d.r * d.r && top[v * n + u]! > 0) { top[v * n + u] = 1e9; out[v * n + u] = d.k; } continue; }
      const w = (a * a * a) ** CRISP;
      if (w > top[v * n + u]!) { top[v * n + u] = w; out[v * n + u] = d.k; }
    }
  }
  return out;
}

/**
 * `on` with every gap narrower than about twice `by` filled in, each filled pixel taking the colour of the nearest
 * one that was there (written into `rgba`).
 */
function joined(on: Uint8Array, rgba: Uint8ClampedArray, n: number, by: number): Uint8Array {
  const off = new Uint8Array(n * n);
  for (let i = 0; i < n * n; i++) off[i] = on[i] ? 0 : 1;
  const far = depth(off, n);
  const grown = new Uint8Array(n * n);
  for (let i = 0; i < n * n; i++) grown[i] = on[i] || far[i]! <= by ? 1 : 0;
  const back = depth(grown, n);
  const out = new Uint8Array(n * n);
  const reach = Math.ceil(by) + 1;
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const i = y * n + x;
    if (on[i]) { out[i] = 1; continue; }
    if (!grown[i] || back[i]! <= by) continue;
    let least = Infinity, from = -1;
    for (let v = Math.max(0, y - reach); v <= Math.min(n - 1, y + reach); v++) for (let u = Math.max(0, x - reach); u <= Math.min(n - 1, x + reach); u++) {
      const d = (u - x) ** 2 + (v - y) ** 2;
      if (on[v * n + u] && d < least) { least = d; from = v * n + u; }
    }
    if (from < 0) continue;
    out[i] = 1;
    rgba.set([rgba[from * 4]!, rgba[from * 4 + 1]!, rgba[from * 4 + 2]!, 255], i * 4);
  }
  return out;
}

/** What an outline encloses, added to it: a figure that is only a drawn line is fitted as what the line goes round. */
function closed(on: Uint8Array, n: number): Uint8Array {
  const out = new Uint8Array(n * n).fill(1);
  const todo: number[] = [];
  const reach = (x: number, y: number): void => { const i = y * n + x; if (x >= 0 && y >= 0 && x < n && y < n && out[i] && !on[i]) { out[i] = 0; todo.push(i); } };
  for (let k = 0; k < n; k++) { reach(k, 0); reach(k, n - 1); reach(0, k); reach(n - 1, k); }
  while (todo.length) { const i = todo.pop()!, x = i % n, y = (i - x) / n; reach(x - 1, y); reach(x + 1, y); reach(x, y - 1); reach(x, y + 1); }
  return out;
}

/** White on a white page is nothing: a colour that pale takes a little of the creature's strongest colour, or of a soft violet. */
function seen(c: readonly number[], list: readonly number[][]): number[] {
  if (Math.min(...c) < 236) return [...c];
  const strong = list.filter((o) => Math.max(...o) - Math.min(...o) > 70)[0] ?? [150, 140, 255];
  return c.map((v, i) => v * 0.86 + strong[i]! * 0.14);
}

/** Fits up to `most` balls to a picture. Null when there is too little in it to fit anything to. */
export function fit(p: Picture, most = BALLS): Fit | null {
  const n = p.size;
  const unit = n / p.span;
  const floor = n - (p.floor / p.span) * n;
  let on = new Uint8Array(n * n);
  let count = 0;
  for (let i = 0; i < n * n; i++) if (p.rgba[i * 4 + 3]! > 110) { on[i] = 1; count++; }
  if (count < 40) return null;
  // Gaps a cursor is too small to show are closed: a head made of motes is a head, and a line with a break in it still goes round.
  const rgba = Uint8ClampedArray.from(p.rgba);
  on = joined(on, rgba, n, Math.max(1.6, (n / p.span) * 0.03));
  count = on.reduce((a, v) => a + v, 0);
  let top = n, foot = -1;
  for (let i = 0; i < n * n; i++) if (on[i]) { top = Math.min(top, Math.floor(i / n)); foot = Math.max(foot, Math.floor(i / n)); }
  const tall = foot - top + 1;
  let { list, of } = colours(rgba, on, n);
  let eye: Eyes | null = p.eyes ? { x: p.eyes.x * unit, y: floor - p.eyes.y * unit, r: p.eyes.r * unit, mid: n / 2 } : findEyes(rgba, on, of, list, n);
  /** Its eyes are drawn on it, so they are not also fitted as patches of colour. */
  const spare = (): void => {
    if (eye) for (const side of [-1, 1]) {
      const ex = eye.mid + side * eye.x, reach = Math.ceil(eye.r * 2.3);
      for (let v = Math.max(0, Math.round(eye.y) - reach); v <= Math.min(n - 1, Math.round(eye.y) + reach); v++) for (let u = Math.max(0, Math.round(ex) - reach); u <= Math.min(n - 1, Math.round(ex) + reach); u++) {
        if (on[v * n + u] && (u - ex) ** 2 + (v - eye.y) ** 2 <= (eye.r * 2.3) ** 2) of[v * n + u] = SPARED;
      }
    }
  };
  spare();
  const small = Math.max(1.3, unit * 0.028);
  let discs: Disc[] = [];
  let deep = depth(on, n);
  let left = Uint8Array.from(on);

  /** Fills the outline: the largest disc inside it that covers the most not yet covered, in the colour most of it is. */
  const fill = (upTo: number, least: number, fresh = 0): void => {
    while (discs.length < upTo) {
      const d = best(deep, left, n, small, least, fresh);
      if (!d) return;
      const tally = new Float32Array(list.length);
      // Balls run together where they meet, so a little past its edge counts as covered too.
      const reach = Math.ceil(d.r * 1.1);
      for (let v = Math.max(0, d.y - reach); v <= Math.min(n - 1, d.y + reach); v++) for (let u = Math.max(0, d.x - reach); u <= Math.min(n - 1, d.x + reach); u++) {
        const far = (u - d.x) ** 2 + (v - d.y) ** 2;
        if (far > d.r * d.r * 1.21) continue;
        left[v * n + u] = 0;
        if (far <= d.r * d.r + 0.5 && of[v * n + u]! < list.length) tally[of[v * n + u]!]!++;
      }
      discs.push({ x: d.x, y: d.y, r: d.r, k: tally.indexOf(Math.max(...tally)), over: false });
    }
  };
  /**
   * Lays colour over what is there. Of every disc inside the outline, in every colour, the one that puts the most
   * pixels right after what it puts wrong: so half a head is a hat, and a face is one colour for all the small
   * marks on it.
   */
  const lay = (upTo: number, least: number): void => {
    // A patch too small to be seen at the size of a cursor is noise, and is left out.
    const patch = Math.max(small * 1.2, tall * 0.05);
    const sizes = [1, 0.78, 0.6, 0.46, 0.34, 0.24];
    while (discs.length < upTo) {
      const now = shown(discs, n);
      let pick: { x: number; y: number; r: number; got: number; k: number } | null = null;
      const wrong = new Int32Array(list.length), right = new Int32Array(list.length);
      for (let y = 0; y < n; y += 2) for (let x = 0; x < n; x += 2) {
        const room = deep[y * n + x]! - 0.5;
        if (room < patch) continue;
        for (const part of sizes) {
          const r = room * part;
          if (r < patch) break;
          if (pick && Math.PI * (r + 1) * (r + 1) <= pick.got) break;
          wrong.fill(0); right.fill(0);
          let rights = 0;
          const reach = Math.ceil(r);
          for (let v = Math.max(0, y - reach); v <= Math.min(n - 1, y + reach); v++) for (let u = Math.max(0, x - reach); u <= Math.min(n - 1, x + reach); u++) {
            const i = v * n + u, k = of[i]!;
            if (k >= list.length || (u - x) * (u - x) + (v - y) * (v - y) > r * r + 0.5) continue;
            if (now[i] === k) { right[k]!++; rights++; } else wrong[k]!++;
          }
          for (let k = 0; k < list.length; k++) {
            const got = wrong[k]! - (rights - right[k]!);
            if (got >= least && (!pick || got > pick.got)) pick = { x, y, r, got, k };
          }
        }
      }
      if (!pick) return;
      discs.push({ x: pick.x, y: pick.y, r: pick.r, k: pick.k, over: true });
    }
  };

  fill(most - PATCHES, Math.max(4, count * 0.004), 0.5);
  // Little of it filled: it is drawn in line, and is fitted as what its line goes round, in a pale of its own colour.
  if (left.reduce((a, v) => a + v, 0) > count * 0.5) {
    const whole = closed(on, n);
    const paper = list[0]!.map((v) => v * 0.2 + 255 * 0.8);
    list = [...list, paper];
    const filled = Uint8ClampedArray.from(rgba);
    for (let i = 0; i < n * n; i++) if (whole[i] && !on[i]) { of[i] = list.length - 1; filled.set([...paper, 255], i * 4); }
    on = whole;
    // Eyes drawn on nothing are on something now.
    if (!eye) { eye = findEyes(filled, on, of, list, n); spare(); }
    count = on.reduce((a, v) => a + v, 0);
    deep = depth(on, n);
    left = Uint8Array.from(on);
    discs = [];
    fill(most - PATCHES, Math.max(4, count * 0.004), 0.5);
  }
  if (!discs.length) return null;
  lay(Math.min(most - (eye ? 1 : 0), discs.length + PATCHES), Math.max(8, count * 0.012));
  fill(most - (eye ? 1 : 0), Math.max(3, count * 0.002), 0.35);

  const base = discs.filter((d) => !d.over);
  const within = (d: Disc, x: number, y: number, k = 1): boolean => (x - d.x) ** 2 + (y - d.y) ** 2 <= d.r * d.r * k * k;
  const largest = (of: Disc[]): Disc | undefined => of.reduce<Disc | undefined>((a, d) => (!a || d.r > a.r ? d : a), undefined);
  let y0 = Infinity, y1 = -Infinity, x0 = Infinity, x1 = -Infinity;
  for (const d of base) { x0 = Math.min(x0, d.x - d.r); x1 = Math.max(x1, d.x + d.r); y0 = Math.min(y0, d.y - d.r); y1 = Math.max(y1, d.y + d.r); }
  // The head: the largest ball of the outline with the eyes on it, or with none, the largest in the upper half.
  const head = (eye && largest(base.filter((d) => within(d, eye.mid, eye.y)))) ?? largest(base.filter((d) => d.y < (y0 + y1) / 2)) ?? largest(base)!;
  // The face sits on the first ball. With eyes, that is a small ball of its own between them, in the colour that
  // is there, so the eyes are where the creature's are whatever shape its head is.
  // Eyes that stand apart on top of a head have nothing between them: the ball is then just below, where there is.
  const mx = eye ? Math.min(n - 1, Math.max(0, Math.round(eye.mid))) : 0;
  let my = eye ? Math.min(n - 1, Math.max(0, Math.round(eye.y))) : 0;
  if (eye) for (let v = my; v <= Math.min(n - 1, my + Math.ceil(eye.x + eye.r * 3)); v++) if (deep[v * n + mx]! - 0.5 >= small) { my = v; break; }
  const room = eye ? deep[my * n + mx]! - 0.5 : 0;
  const under = eye && room >= small ? shown(discs, n)[my * n + mx]! : NONE;
  const face: Disc | null = eye && room >= small ? { x: eye.mid, y: my, r: Math.max(small, Math.min(room, eye.x * 0.9)), k: under < list.length ? under : head.k, over: false } : null;
  const order = face ? [face, ...discs] : [head, ...discs.filter((d) => d !== head)];

  // Into the cursor's square: as tall or as wide as a cursor is, stood on the same line, about its own middle.
  const s = Math.min(TALL / (y1 - y0), WIDE / (x1 - x0));
  const mid = Math.abs((x0 + x1) / 2 - n / 2) < (x1 - x0) * 0.12 ? n / 2 : (x0 + x1) / 2;
  const balls = order.slice(0, most).map((d): FitBall => ({
    x: (d.x - mid) * s, y: FOOT - (y1 - d.y) * s, r: Math.max(0.03, d.r * s),
    c: hex(seen(list[d.k]!, list)),
    ...(d.over ? { over: true } : {}),
    ...(d === head || d === face || within(head, d.x, d.y, 1.12) || d.y < head.y ? { move: "head" as const } : {}),
  }));
  return { balls, eye: eye && face ? [eye.x / face.r, (eye.y - face.y) / face.r, Math.min(BIG / s, Math.max(eye.r * 0.8, EYE / s)) / face.r] : null };
}
