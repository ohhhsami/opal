// Egg's own stroke typeface for text parts (plan/38-figure-look.md, Letters): every character on a keyboard as a
// few pen strokes, drawn with one round pen. Plain numbers, so it runs and tests without a GPU. A character sits in
// a cell `ADVANCE` wide and `PITCH` tall: its baseline is y 0, small letters reach 4, capitals 6, tails go to -1.8.
// All cells are the same, as ASCII art needs: `|` nearly meets the one under it and `_` runs into the next.
import type { P2 } from "./shapes.ts";

export const ADVANCE = 6;
export const PITCH = 10;
/** Where a cell's left edge and its foot are, from the character's own nought. */
export const CELL = { left: -1, foot: -2.25 } as const;
/** Half the pen's width at `bold` 1. */
export const NIB = 0.45;

// A character is strokes, `;` between them. A stroke is points `x y x y`, or one point (a dot), or
// `a cx cy rx ry from to` (part of an ellipse, in degrees, anticlockwise when `to` is the larger), or `s x y ...`
// (a smooth curve through the points).
const WRITTEN: Record<string, string> = {
  "!": "2 6 2 1.75; 2 0.1",
  '"': "1.25 6 1.25 4.5; 2.75 6 2.75 4.5",
  "#": "1 0 1.5 6; 2.5 0 3 6; 0 4 4 4; 0 2 4 2",
  $: "a 2 4.25 1.8 1.25 30 270; a 2 1.75 2 1.25 90 -150; 2 6.75 2 -0.75",
  "%": "a 1 5 1 1 0 360; a 3 1 1 1 0 360; 0.25 0 3.75 6",
  "&": "s 4 0 2.6 1.8 1.15 3.9 1 5.1 1.9 6 2.8 5.1 2.2 3.8 0.5 2.2 0.2 1.1 1.2 0.05 2.4 0.3 3.4 1.4 4 2.8",
  "'": "2 6 2 4.5",
  "(": "a 4 3 2 4.25 110 250",
  ")": "a 0 3 2 4.25 70 -70",
  "*": "2 5.25 2 1.75; 0.5 4.4 3.5 2.6; 0.5 2.6 3.5 4.4",
  "+": "2 1 2 5; 0 3 4 3",
  ",": "2.1 0.5 1.5 -1.25",
  "-": "0.5 3 3.5 3",
  ".": "2 0.15",
  "/": "0.25 -1.5 3.75 7",
  "0": "a 2 3 2 3 0 360; 1.2 1.6 2.8 4.4",
  "1": "0.75 4.5 2.25 6 2.25 0; 0.75 0 3.75 0",
  "2": "a 2 4.25 1.9 1.75 160 -45; 3.34 3.01 0 0 4 0",
  "3": "a 1.9 4.5 1.9 1.5 150 -90; a 1.9 1.5 2.1 1.5 90 -150",
  "4": "3 0 3 6 0 1.75 4 1.75",
  "5": "3.75 6 0.5 6 0.29 3.12; a 1.9 1.9 2.1 1.9 140 -150",
  "6": "a 2 1.9 2 1.9 0 360; a 2.6 1.9 2.6 4.1 180 75",
  "7": "0 6 4 6 1.5 0",
  "8": "a 2 4.5 1.7 1.5 0 360; a 2 1.5 2 1.5 0 360",
  "9": "a 2 4.1 2 1.9 0 360; a 1.4 4.1 2.6 4.1 0 -105",
  ":": "2 3.6; 2 0.4",
  ";": "2 3.6; 2.1 0.5 1.5 -1.25",
  "<": "3.75 5.25 0.5 3 3.75 0.75",
  "=": "0.25 4 3.75 4; 0.25 2 3.75 2",
  ">": "0.25 5.25 3.5 3 0.25 0.75",
  "?": "a 2 4.5 1.8 1.5 170 -90; 2 3 2 1.9; 2 0.1",
  "@": "a 2.1 2.8 1 1.2 0 360; 3.1 4 3.1 2.2; a 3.6 2.2 0.5 0.6 180 360; a 2.05 2.8 2.05 3.5 -10 300",
  A: "0 0 2 6 4 0; 0.75 2.25 3.25 2.25",
  B: "0 0 0 6; 0 6 2.25 6; a 2.25 4.5 1.5 1.5 90 -90; 0 3 2.5 3; a 2.5 1.5 1.5 1.5 90 -90; 0 0 2.5 0",
  C: "a 2 3 2 3 45 315",
  D: "0 0 0 6; 0 6 1.5 6; a 1.5 3 2.5 3 90 -90; 0 0 1.5 0",
  E: "4 6 0 6 0 0 4 0; 0 3 3 3",
  F: "4 6 0 6 0 0; 0 3 3 3",
  G: "a 2 3 2 3 45 360; 4 3 2.25 3",
  H: "0 0 0 6; 4 0 4 6; 0 3 4 3",
  I: "0.75 6 3.25 6; 2 6 2 0; 0.75 0 3.25 0",
  J: "1.25 6 3.5 6 3.5 1.75; a 1.75 1.75 1.75 1.75 0 -180",
  K: "0 0 0 6; 4 6 0 2.5; 1.3 3.65 4 0",
  L: "0 6 0 0 4 0",
  M: "0 0 0 6 2 2.5 4 6 4 0",
  N: "0 0 0 6 4 0 4 6",
  O: "a 2 3 2 3 0 360",
  P: "0 0 0 6; 0 6 2.25 6; a 2.25 4.25 1.75 1.75 90 -90; 0 2.5 2.25 2.5",
  Q: "a 2 3 2 3 0 360; 2.5 1.5 4.25 -0.75",
  R: "0 0 0 6; 0 6 2.25 6; a 2.25 4.25 1.75 1.75 90 -90; 0 2.5 2.25 2.5; 2 2.5 4 0",
  S: "a 2 4.5 1.9 1.5 30 270; a 2 1.5 2 1.5 90 -150",
  T: "0 6 4 6; 2 6 2 0",
  U: "0 6 0 2; a 2 2 2 2 180 360; 4 2 4 6",
  V: "0 6 2 0 4 6",
  W: "0 6 1 0 2 4 3 0 4 6",
  X: "0 0 4 6; 0 6 4 0",
  Y: "0 6 2 3 4 6; 2 3 2 0",
  Z: "0 6 4 6 0 0 4 0",
  "[": "3.25 7 1.5 7 1.5 -1 3.25 -1",
  "\\": "0.25 7 3.75 -1.5",
  "]": "0.75 7 2.5 7 2.5 -1 0.75 -1",
  "^": "0.5 3.5 2 6 3.5 3.5",
  _: "-0.75 -1.5 4.75 -1.5",
  "`": "1.25 6.25 2.5 4.75",
  a: "a 2 2 2 2 0 360; 4 4 4 0",
  b: "0 6 0 0; a 2 2 2 2 0 360",
  c: "a 2 2 2 2 45 315",
  d: "4 6 4 0; a 2 2 2 2 0 360",
  e: "0 2 4 2; a 2 2 2 2 0 315",
  f: "a 2.75 4.75 1.25 1.25 30 180; 1.5 4.75 1.5 0; 0.25 3.5 3 3.5",
  g: "a 2 2 2 2 0 360; 4 4 4 -0.25; a 2 -0.25 2 1.5 0 -150",
  h: "0 6 0 0; a 2 2 2 2 180 0; 4 2 4 0",
  i: "2 4 2 0; 2 5.65",
  j: "2.5 4 2.5 -0.3; a 1 -0.3 1.5 1.5 0 -120; 2.5 5.65",
  k: "0 6 0 0; 3.5 4 0 1.5; 1.25 2.4 3.75 0",
  l: "2 6 2 1; a 3 1 1 1 180 270",
  m: "0 4 0 0; a 1 3 1 1 180 0; 2 3 2 0; a 3 3 1 1 180 0; 4 3 4 0",
  n: "0 4 0 0; a 2 2 2 2 180 0; 4 2 4 0",
  o: "a 2 2 2 2 0 360",
  p: "0 4 0 -1.8; a 2 2 2 2 0 360",
  q: "4 4 4 -1.8; a 2 2 2 2 0 360",
  r: "0.5 4 0.5 0; a 2.5 2 2 2 180 60",
  s: "a 2 3 1.8 1 30 270; a 2 1 2 1 90 -150",
  t: "1.5 5.5 1.5 1.25; a 2.75 1.25 1.25 1.25 180 300; 0.25 4 3.25 4",
  u: "0 4 0 2; a 2 2 2 2 180 360; 4 4 4 0",
  v: "0 4 2 0 4 4",
  w: "0 4 1 0 2 3 3 0 4 4",
  x: "0 0 4 4; 0 4 4 0",
  y: "0 4 2 0; 4 4 1.1 -1.8",
  z: "0 4 4 4 0 0 4 0",
  "{": "s 3.25 7 2.4 6.6 2.1 5.5 2.1 4 1.7 3.2 0.75 3 1.7 2.8 2.1 2 2.1 0.5 2.4 -0.6 3.25 -1",
  "|": "2 -1.75 2 7.25",
  "}": "s 0.75 7 1.6 6.6 1.9 5.5 1.9 4 2.3 3.2 3.25 3 2.3 2.8 1.9 2 1.9 0.5 1.6 -0.6 0.75 -1",
  "~": "s 0.25 2.6 1.1 3.6 2 3 2.9 2.4 3.75 3.4",
};

/** Part of an ellipse as points, one every `step` degrees or closer. */
function arc(n: number[], step: number): P2[] {
  const [cx, cy, rx, ry, from, to] = n as [number, number, number, number, number, number];
  const count = Math.max(2, Math.ceil(Math.abs(to - from) / step));
  return Array.from({ length: count + 1 }, (_, i) => {
    const a = ((from + ((to - from) * i) / count) * Math.PI) / 180;
    return [cx + Math.cos(a) * rx, cy + Math.sin(a) * ry] as P2;
  });
}

/** A smooth curve through the points, `per` pieces between each two. */
function smooth(points: P2[], per: number): P2[] {
  const at = (i: number) => points[Math.min(points.length - 1, Math.max(0, i))]!;
  const out: P2[] = [];
  for (let i = 0; i < points.length - 1; i++) {
    const [p0, p1, p2, p3] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    for (let k = 0; k < per; k++) {
      const t = k / per;
      const blend = (a: number, b: number, c: number, d: number) => 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t);
      out.push([blend(p0[0], p1[0], p2[0], p3[0]), blend(p0[1], p1[1], p2[1], p3[1])]);
    }
  }
  out.push(points[points.length - 1]!);
  return out;
}

const pairs = (n: number[]): P2[] => Array.from({ length: Math.floor(n.length / 2) }, (_, i) => [n[i * 2]!, n[i * 2 + 1]!] as P2);

function strokesOf(written: string, fine: boolean): P2[][] {
  return written.split(";").map((stroke) => {
    const words = stroke.trim().split(/\s+/);
    const kind = words[0] === "a" || words[0] === "s" ? words.shift()! : "";
    const n = words.map(Number);
    if (kind === "a") return arc(n, fine ? 10 : 20);
    if (kind === "s") return smooth(pairs(n), fine ? 6 : 3);
    return pairs(n);
  });
}

const kept = new Map<string, P2[][]>();

/** Whether the typeface has this character. Every printable ASCII one but the space is drawn. */
export const hasGlyph = (ch: string): boolean => ch in WRITTEN;

/** The strokes of a character, each a run of points in the character's own units. `fine` draws its curves in more pieces. */
export function glyph(ch: string, fine = false): P2[][] {
  const key = `${fine ? 1 : 0}${ch}`;
  let known = kept.get(key);
  if (!known) kept.set(key, (known = strokesOf(WRITTEN[ch] ?? WRITTEN["?"]!, fine)));
  return known;
}
