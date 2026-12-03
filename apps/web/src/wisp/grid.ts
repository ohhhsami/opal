// What the cursor's fit does to a picture as a grid of pixels before any ball is placed (fit.ts): how deep each
// pixel lies, gaps closed, small holes filled, an outline's inside found, and whatever is too thin to hold a ball
// made stout enough to hold one. A filled pixel takes the colour of the nearest that was there. No DOM: tested.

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

/**
 * `on` with every gap narrower than about twice `by` filled in, each filled pixel taking the colour of the nearest
 * one that was there (written into `rgba`).
 */
export function joined(on: Uint8Array, rgba: Uint8ClampedArray, n: number, by: number): Uint8Array {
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
export function closed(on: Uint8Array, n: number): Uint8Array {
  const out = new Uint8Array(n * n).fill(1);
  const todo: number[] = [];
  const reach = (x: number, y: number): void => { const i = y * n + x; if (x >= 0 && y >= 0 && x < n && y < n && out[i] && !on[i]) { out[i] = 0; todo.push(i); } };
  for (let k = 0; k < n; k++) { reach(k, 0); reach(k, n - 1); reach(0, k); reach(n - 1, k); }
  while (todo.length) { const i = todo.pop()!, x = i % n, y = (i - x) / n; reach(x - 1, y); reach(x + 1, y); reach(x, y - 1); reach(x, y + 1); }
  return out;
}

/** The pixel of `from` nearest `x`, `y` within `reach`, or -1. */
function nearest(from: Uint8Array, n: number, x: number, y: number, reach: number): number {
  let least = Infinity, at = -1;
  for (let v = Math.max(0, y - reach); v <= Math.min(n - 1, y + reach); v++) for (let u = Math.max(0, x - reach); u <= Math.min(n - 1, x + reach); u++) {
    const d = (u - x) ** 2 + (v - y) ** 2;
    if (from[v * n + u] && d < least) { least = d; at = v * n + u; }
  }
  return at;
}

/**
 * `on` with every hole it wholly encloses of `most` pixels or fewer filled: the gaps in a scribbled head, the
 * middle of a small ring. A hole a cursor could show (the inside of a jar) is left.
 */
export function holes(on: Uint8Array, rgba: Uint8ClampedArray, n: number, most: number): Uint8Array {
  const whole = closed(on, n);
  const out = Uint8Array.from(on);
  const done = new Uint8Array(n * n);
  const todo: number[] = [];
  for (let start = 0; start < n * n; start++) {
    if (on[start] || !whole[start] || done[start]) continue;
    const own: number[] = [];
    // What it is a hole in: the colour most of its edge is. A mark drawn in it (an eye) is less of the edge.
    const edge = new Map<number, [number, number]>();
    done[start] = 1;
    todo.push(start);
    while (todo.length) {
      const i = todo.pop()!, x = i % n, y = (i - x) / n;
      own.push(i);
      for (const [u, v] of [[x - 1, y], [x + 1, y], [x, y - 1], [x, y + 1]] as const) {
        const j = v * n + u;
        if (u < 0 || v < 0 || u >= n || v >= n) continue;
        if (on[j]) {
          const key = ((rgba[j * 4]! >> 5) << 6) | ((rgba[j * 4 + 1]! >> 5) << 3) | (rgba[j * 4 + 2]! >> 5);
          const seen = edge.get(key);
          if (seen) seen[0]++; else edge.set(key, [1, j]);
        } else if (whole[j] && !done[j]) { done[j] = 1; todo.push(j); }
      }
    }
    if (own.length > most || !edge.size) continue;
    const from = [...edge.values()].reduce((a, b) => (b[0] > a[0] ? b : a))[1];
    for (const i of own) {
      out[i] = 1;
      rgba.set([rgba[from * 4]!, rgba[from * 4 + 1]!, rgba[from * 4 + 2]!, 255], i * 4);
    }
  }
  return out;
}

/**
 * `on` with whatever is too thin to hold a ball of radius `r` grown until it can: a stroke of a pen becomes a
 * band, a mote a dot. What is already stout enough is left as it is.
 */
export function stout(on: Uint8Array, rgba: Uint8ClampedArray, n: number, r: number): Uint8Array {
  const deep = depth(on, n);
  // Everything a ball of that size reaches from somewhere it fits.
  const held = new Uint8Array(n * n);
  const reach = Math.ceil(r);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    if (deep[y * n + x]! - 0.5 < r) continue;
    for (let v = Math.max(0, y - reach); v <= Math.min(n - 1, y + reach); v++) for (let u = Math.max(0, x - reach); u <= Math.min(n - 1, x + reach); u++) if ((u - x) ** 2 + (v - y) ** 2 <= r * r + 0.5) held[v * n + u] = 1;
  }
  const thin = new Uint8Array(n * n);
  const rest = new Uint8Array(n * n);
  let any = false;
  for (let i = 0; i < n * n; i++) {
    thin[i] = on[i] && !held[i] ? 1 : 0;
    rest[i] = thin[i] ? 0 : 1;
    any ||= !!thin[i];
  }
  if (!any) return on;
  // A stroke's colour is the colour along its middle: its edge is the figure's line, or the page showing through.
  const core = new Uint8Array(n * n);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const i = y * n + x;
    if (!thin[i]) continue;
    let most = 0;
    for (let v = Math.max(0, y - 1); v <= Math.min(n - 1, y + 1); v++) for (let u = Math.max(0, x - 1); u <= Math.min(n - 1, x + 1); u++) most = Math.max(most, deep[v * n + u]!);
    core[i] = deep[i]! >= most ? 1 : 0;
  }
  const far = depth(rest, n);
  const out = Uint8Array.from(on);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const i = y * n + x;
    if (!thin[i] && (on[i] || far[i]! > r + 0.5)) continue;
    const from = nearest(core, n, x, y, reach + 3);
    if (from < 0) continue;
    out[i] = 1;
    rgba.set([rgba[from * 4]!, rgba[from * 4 + 1]!, rgba[from * 4 + 2]!, 255], i * 4);
  }
  return out;
}
