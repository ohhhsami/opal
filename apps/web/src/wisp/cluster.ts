// Cursors at rest share one place by the line. One fills it. Two are half the size and turn about each other, and
// each one more makes them all smaller. No DOM: tested.

/** Radians a second: once round in about eight seconds. */
const TURN = 0.8;
/** Half the place's width in px, and half a cursor's at full size. */
const PLACE = 22, BODY = 20;

/** How large each of `n` is drawn, of its full size. */
export const clusterSize = (n: number): number => (n <= 1 ? 1 : 1 / Math.sqrt(2 * n));

/** Where the `i`th of `n` is, in px from the middle of the place, `t` seconds in. */
export function clusterPlace(n: number, i: number, t: number): { x: number; y: number } {
  if (n <= 1) return { x: 0, y: 0 };
  const r = PLACE - BODY * clusterSize(n), a = t * TURN + (i / n) * Math.PI * 2;
  return { x: Math.cos(a) * r, y: Math.sin(a) * r };
}
