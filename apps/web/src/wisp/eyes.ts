// Finding a creature's eyes in a picture of it, for one whose face is drawn on and not said (most figures:
// plan/38-figure-look.md). Eyes are two small round marks of one colour, side by side at one height, each wholly
// on the creature, and much darker than what is round them (or light, on something dark). The likeliest pair is
// taken; with no such pair it has no eyes to draw, and none are made up. No DOM: tested.

/** In pixels: how far each eye is from the middle between them, their height, their radius, and where that middle is across. */
export type Eyes = { x: number; y: number; r: number; mid: number };

type Mark = { x: number; y: number; area: number; dark: boolean; contrast: number };
const lum = (c: readonly number[]): number => 0.3 * c[0]! + 0.59 * c[1]! + 0.11 * c[2]!;

/** `of` is which of the colours in `list` each pixel is; `on` is where the creature is. */
export function findEyes(rgba: ArrayLike<number>, on: Uint8Array, of: Uint8Array, list: readonly number[][], n: number): Eyes | null {
  let count = 0;
  for (let i = 0; i < n * n; i++) count += on[i]!;
  const done = new Uint8Array(n * n);
  const marks: Mark[] = [];
  const todo: number[] = [];
  for (let start = 0; start < n * n; start++) {
    if (!on[start] || done[start]) continue;
    // One patch of one colour: every pixel of it that touches.
    const k = of[start]!;
    const own: number[] = [];
    let x0 = n, x1 = -1, y0 = n, y1 = -1, sx = 0, sy = 0;
    done[start] = 1;
    todo.push(start);
    while (todo.length) {
      const i = todo.pop()!, x = i % n, y = (i - x) / n;
      own.push(i);
      sx += x; sy += y;
      x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
      for (const [u, v] of [[x - 1, y], [x + 1, y], [x, y - 1], [x, y + 1]] as const) {
        const j = v * n + u;
        if (u >= 0 && v >= 0 && u < n && v < n && on[j] && !done[j] && of[j] === k) { done[j] = 1; todo.push(j); }
      }
    }
    const area = own.length, wide = x1 - x0 + 1, tall = y1 - y0 + 1;
    if (area < 3 || area > Math.max(12, count * 0.02) || wide / tall < 0.45 || wide / tall > 2.2 || area / (wide * tall) < 0.5) continue;
    // What is round it: all of it has to be the creature, and of another shade.
    const mine = new Set(own);
    let ring = 0, solid = 0, light = 0;
    for (let v = y0 - 2; v <= y1 + 2; v++) for (let u = x0 - 2; u <= x1 + 2; u++) {
      if (mine.has(v * n + u)) continue;
      ring++;
      if (u < 0 || v < 0 || u >= n || v >= n || !on[v * n + u]) continue;
      solid++;
      light += lum([rgba[(v * n + u) * 4]!, rgba[(v * n + u) * 4 + 1]!, rgba[(v * n + u) * 4 + 2]!]);
    }
    if (solid < ring * 0.85) continue;
    const here = lum(list[k]!), round = light / solid;
    if (here < 125 && round - here >= 60) marks.push({ x: sx / area, y: sy / area, area, dark: true, contrast: round - here });
    else if (round < 95 && here > 185) marks.push({ x: sx / area, y: sy / area, area, dark: false, contrast: here - round });
  }

  let pick: { score: number; eyes: Eyes } | null = null;
  for (let i = 0; i < marks.length; i++) for (let j = i + 1; j < marks.length; j++) {
    const a = marks[i]!, b = marks[j]!;
    if (a.dark !== b.dark || Math.max(a.area, b.area) > Math.min(a.area, b.area) * 2.2) continue;
    const r = Math.sqrt((a.area + b.area) / 2 / Math.PI), apart = Math.abs(a.x - b.x), y = (a.y + b.y) / 2, mid = (a.x + b.x) / 2;
    if (Math.abs(a.y - b.y) > Math.max(1.5, r * 0.7) || apart < r * 2.2 || apart > r * 14) continue;
    // They sit about the middle of what they are on.
    let l = n, rt = -1;
    for (let u = 0; u < n; u++) if (on[Math.round(y) * n + u]) { l = Math.min(l, u); rt = Math.max(rt, u); }
    if (Math.abs(mid - (l + rt) / 2) > (rt - l) * 0.22) continue;
    const score = (a.area + b.area) * (a.contrast + b.contrast);
    if (!pick || score > pick.score) pick = { score, eyes: { x: apart / 2, y, r: Math.max(1, r), mid } };
  }
  return pick?.eyes ?? null;
}
