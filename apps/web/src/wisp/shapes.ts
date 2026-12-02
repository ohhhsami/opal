// What a hatchling's cursor looks like while it does each kind of thing. A shape is a few strokes, drawn in a
// square from -1 to 1 with y pointing down, that change with time. The cursor's balls are spread along them,
// so each shape is the icon of an action, moving: a prompt that blinks, a lens that scans, a tick that draws.
export type Pt = readonly [number, number];
/** A polyline and its share of the balls. The share is fixed, so balls do not jump strokes as a shape moves. */
export type Stroke = { pts: Pt[]; w: number };
export type Shape = {
  /** Half the icon's size, in pixels. */ scale: number;
  /** A ball's radius, in pixels. */ r: number;
  strokes: (t: number) => Stroke[];
  /** A body instead of strokes: every ball's own place and size (x, y, radius, in the same square). Writes BALLS triples. */
  body?: (t: number, out: Float32Array) => void;
};

export const BALLS = 30;
const TAU = Math.PI * 2;
const { sin, cos, abs, min, max } = Math;

const line = (a: Pt, b: Pt, w: number): Stroke => ({ pts: [a, b], w });
const dot = (x: number, y: number, w: number): Stroke => ({ pts: [[x, y]], w });
function arc(cx: number, cy: number, rx: number, ry: number, from: number, to: number, w: number, turn = 0): Stroke {
  const pts: Pt[] = [];
  const c = cos(turn), s = sin(turn);
  for (let i = 0; i <= 16; i++) {
    const a = from + ((to - from) * i) / 16;
    const x = cos(a) * rx, y = sin(a) * ry;
    pts.push([cx + x * c - y * s, cy + x * s + y * c]);
  }
  return { pts, w };
}
const ring = (cx: number, cy: number, r: number, w: number, from = 0): Stroke => arc(cx, cy, r, r, from, from + TAU * (1 - 1 / 17), w);
const lengthOf = (pts: Pt[]) => pts.slice(1).reduce((n, p, i) => n + Math.hypot(p[0] - pts[i]![0], p[1] - pts[i]![1]), 0);
/** The first part of a polyline, by length. */
function partial(pts: Pt[], part: number): Pt[] {
  let left = lengthOf(pts) * min(1, max(0.001, part));
  const out: Pt[] = [pts[0]!];
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1]!, b = pts[i]!;
    const d = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (d >= left) { const k = d ? left / d : 0; out.push([a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k]); break; }
    out.push(b);
    left -= d;
  }
  return out;
}
/** 0 to 1 and back, with a rest at each end. */
const pulse = (t: number, period: number) => { const p = (t % period) / period; return min(1, max(0, 2.6 * (0.5 - abs(p - 0.5)) - 0.15)); };
/** Rises from 0 to 1 over the first part of the period, then holds. */
const draw = (t: number, period: number, part = 0.7) => min(1, (t % period) / period / part);

export const SHAPES = {
  /** Small enough to work on a small picture of a screen: one bright dot, breathing. */
  dot: { scale: 3, r: 3.1, strokes: (t) => [ring(0, 0, 0.5 + 0.18 * sin(t * 3), 1, t * 0.8)] },
  /** Nothing in particular: a small pool of liquid that never quite holds a shape. */
  rest: { scale: 15, r: 6.4, strokes: (t) => [{ w: 1, pts: Array.from({ length: 18 }, (_, i): Pt => {
    const a = (i / 18) * TAU + t * 0.25;
    const r = 0.42 + 0.2 * sin(a * 2 + t * 0.9) + 0.14 * sin(a * 3 - t * 1.3);
    return [cos(a) * r, sin(a) * r * 0.9];
  }) }] },
  /** Thinking: a core, with three thoughts circling it. */
  think: { scale: 21, r: 4.4, strokes: (t) => [
    ring(0, 0, 0.24 + 0.05 * sin(t * 2.2), 0.46, t * 0.6),
    ...[0, 1, 2].map((i) => { const a = t * 2.1 + (i * TAU) / 3; return dot(cos(a) * 0.92, sin(a) * 0.62, 0.18); }),
  ] },
  /** Saying something: three dots, rising in turn. */
  speak: { scale: 20, r: 4.8, strokes: (t) => [-0.72, 0, 0.72].map((x, i) => dot(x, -0.38 * max(0, sin(t * 5.2 - i * 0.9)), 1 / 3)) },
  /** A shell command: a prompt, and a caret that blinks. */
  bash: { scale: 21, r: 3.7, strokes: (t) => {
    const on = pulse(t, 1.1);
    const nudge = 0.08 * on;
    return [
      { w: 0.56, pts: [[-0.9 + nudge, -0.62], [-0.18 + nudge, 0], [-0.9 + nudge, 0.62]] },
      line([0.12, 0.66], [0.12 + 0.78 * (0.12 + 0.88 * on), 0.66], 0.44),
    ];
  } },
  /** Reading: a lens that scans across. */
  read: { scale: 21, r: 3.5, strokes: (t) => {
    const x = 0.2 * sin(t * 1.8), y = 0.1 * cos(t * 2.3);
    return [ring(-0.18 + x, -0.18 + y, 0.56, 0.72, t * 0.4), line([0.26 + x, 0.26 + y], [0.86 + x, 0.86 + y], 0.28)];
  } },
  /**
   * Writing: a pen, held at a slant above the line it is leaving. The pen is a thick barrel that narrows to
   * a point, and its point stays clear of the line, so the two never run together into one stroke.
   */
  write: { scale: 23, r: 3, strokes: (t) => {
    const p = draw(t, 2);
    const endX = -0.9 + p;
    // The point hovers over the end of the line and trembles as it writes.
    const tip: Pt = [endX + 0.06, 0.4 + 0.05 * sin(t * 20)];
    const dx = 0.57, dy = -0.82, nx = 0.82 * 0.12, ny = 0.57 * 0.12;
    const along = (k: number, side: number): Pt => [tip[0] + dx * k + nx * side, tip[1] + dy * k + ny * side];
    return [
      line([-0.9, 0.86], [max(-0.89, endX), 0.86], 0.2),
      { w: 0.35, pts: [tip, along(0.3, 1), along(1.2, 1)] },
      { w: 0.35, pts: [tip, along(0.3, -1), along(1.2, -1)] },
      line(along(1.2, 1), along(1.2, -1), 0.1),
    ];
  } },
  /** Filling in data: rows that fill one after another. */
  data: { scale: 20, r: 3.6, strokes: (t) => [-0.62, 0, 0.62].map((y, i) => {
    const p = min(1, max(0.06, ((t % 2.1) / 2.1) * 4.4 - i * 0.9));
    return line([-0.82, y], [-0.82 + 1.64 * p, y], 1 / 3);
  }) },
  /** Checking: a tick, drawn again and again. */
  check: { scale: 21, r: 3.9, strokes: (t) => [{ w: 1, pts: partial([[-0.82, 0.02], [-0.28, 0.6], [0.86, -0.62]], 0.12 + 0.88 * draw(t, 1.9, 0.3)) }] },
  /** Drawing a card: a frame, traced by a pen. */
  draw: { scale: 19, r: 3.5, strokes: (t) => {
    const k = (t * 0.9) % 4, side = Math.floor(k), u = k - side;
    const corners: Pt[] = [[-0.76, -0.58], [0.76, -0.58], [0.76, 0.58], [-0.76, 0.58]];
    const a = corners[side]!, b = corners[(side + 1) % 4]!;
    return [{ w: 0.84, pts: [...corners, [-0.76, -0.42]] }, dot(a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, 0.16)];
  } },
  /** Asking you: a question mark that bobs. */
  ask: { scale: 21, r: 3.7, strokes: (t) => {
    const y = 0.06 * sin(t * 3);
    return [
      { w: 0.78, pts: [...arc(0, -0.42 + y, 0.46, 0.44, -Math.PI * 0.95, Math.PI * 0.5, 1).pts, [0, 0.32 + y]] },
      dot(0, 0.84 - 0.12 * max(0, sin(t * 6)), 0.22),
    ];
  } },
  /** The web: a signal going out, wave after wave. */
  web: { scale: 22, r: 2.9, strokes: (t) => [
    dot(0, 0.8, 0.14),
    ...[0.62, 1.36].map((r, i) => { const k = r + 0.06 * sin(t * 4.5 - i * 1.4); return arc(0, 0.8, k, k, -Math.PI * 0.75, -Math.PI * 0.25, [0.34, 0.52][i]!); }),
  ] },
  /** A helper sent off: one drop becoming two. */
  split: { scale: 21, r: 4.6, strokes: (t) => {
    const d = 0.82 * pulse(t, 2.4), a = t * 0.8;
    return [ring(cos(a) * d, sin(a) * d * 0.45, 0.2, 0.5, a), ring(-cos(a) * d, -sin(a) * d * 0.45, 0.2, 0.5, -a)];
  } },
  /** An analyst: bars that rise and fall. */
  bars: { scale: 20, r: 3.7, strokes: (t) => [-0.64, 0, 0.64].map((x, i) => line([x, 0.8], [x, 0.8 - (0.5 + 1.0 * (0.5 + 0.5 * sin(t * 2.2 + i * 1.9)))], 1 / 3)) },
  /** A reviewer: an eye that looks along the work and blinks. */
  eye: { scale: 21, r: 3.3, strokes: (t) => {
    const open = 0.56 * min(1, abs(sin(t * 0.9)) * 6);
    return [arc(0, 0, 0.9, open, Math.PI, TAU, 0.38), arc(0, 0, 0.9, open, 0, Math.PI, 0.38), dot(0.36 * sin(t * 1.7), 0, 0.24)];
  } },
  /** A tidier: loose things, snapped into rows. */
  grid: { scale: 19, r: 4.1, strokes: (t) => {
    const loose = 1 - min(1, pulse(t, 2.6) * 1.6);
    return Array.from({ length: 9 }, (_, i) => dot((i % 3 - 1) * 0.68 + loose * 0.3 * sin(i * 7.3 + t * 2), (Math.floor(i / 3) - 1) * 0.68 + loose * 0.3 * cos(i * 4.1 + t * 1.6), 1 / 9));
  } },
  /** A grounder: two links, pulling together. */
  link: { scale: 21, r: 3.3, strokes: (t) => { const d = 0.44 + 0.07 * sin(t * 2.4); return [ring(-d, 0, 0.42, 0.5), ring(d, 0, 0.42, 0.5, Math.PI)]; } },
  /** Asking for a newcomer: the bus that brings one, on its way, its wheels turning. */
  bus: { scale: 21, r: 3.2, strokes: (t) => {
    const x = 0.1 * sin(t * 2.2);
    const body: Pt[] = [[-0.86, 0.3], [-0.86, -0.3], [-0.68, -0.54], [0.7, -0.54], [0.86, -0.34], [0.86, 0.3], [-0.86, 0.3]];
    return [
      { w: 0.6, pts: body.map(([px, py]): Pt => [px + x, py]) },
      line([-0.5 + x, -0.14], [0.52 + x, -0.14], 0.14),
      ring(-0.46 + x, 0.46, 0.15, 0.13, t * 5),
      ring(0.46 + x, 0.46, 0.15, 0.13, t * 5),
    ];
  } },
  /** Finished. */
  done: { scale: 21, r: 4.2, strokes: () => [{ w: 1, pts: [[-0.82, 0.02], [-0.28, 0.6], [0.86, -0.62]] }] },
  /** It went wrong. */
  fail: { scale: 20, r: 3.9, strokes: () => [line([-0.7, -0.7], [0.7, 0.7], 0.5), line([0.7, -0.7], [-0.7, 0.7], 0.5)] },
} satisfies Record<string, Shape>;

export type ShapeName = keyof typeof SHAPES;

/** Spreads `n` points along a shape's strokes, each stroke getting its fixed share. Writes x, y pairs into `out`. */
export function sample(strokes: Stroke[], n: number, out: Float32Array): void {
  const total = strokes.reduce((a, s) => a + s.w, 0) || 1;
  // Largest remainder, so the shares always add up to n.
  const exact = strokes.map((s) => (s.w / total) * n);
  const count = exact.map(Math.floor);
  let left = n - count.reduce((a, b) => a + b, 0);
  for (const i of exact.map((e, j) => [e - Math.floor(e), j] as const).sort((a, b) => b[0] - a[0] || a[1] - b[1]).map((x) => x[1])) { if (left-- <= 0) break; count[i]!++; }
  let k = 0;
  strokes.forEach((s, si) => {
    const c = count[si]!;
    const len = lengthOf(s.pts);
    for (let j = 0; j < c; j++) {
      let at = c === 1 ? len / 2 : (len * j) / (c - 1);
      let x = s.pts[0]![0], y = s.pts[0]![1];
      for (let i = 1; i < s.pts.length; i++) {
        const a = s.pts[i - 1]!, b = s.pts[i]!;
        const d = Math.hypot(b[0] - a[0], b[1] - a[1]);
        if (at <= d || i === s.pts.length - 1) { const u = d ? min(1, at / d) : 0; x = a[0] + (b[0] - a[0]) * u; y = a[1] + (b[1] - a[1]) * u; break; }
        at -= d;
      }
      out[k * 2] = x;
      out[k * 2 + 1] = y;
      k++;
    }
  });
}
