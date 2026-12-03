// Which stop is next in a direction: the highlight crosses what is on screen as over a grid.
import type { Point, TargetRect } from "../types.ts";

export type Dir = "left" | "right" | "up" | "down";

export const centreOf = (r: TargetRect): Point => ({ x: r.left + r.width / 2, y: r.top + r.height / 2 });

/** 0 inside the rect, else the distance to its nearest edge. */
export function rectDistance(r: TargetRect, p: Point): number {
  const dx = Math.max(r.left - p.x, 0, p.x - (r.left + r.width));
  const dy = Math.max(r.top - p.y, 0, p.y - (r.top + r.height));
  return Math.hypot(dx, dy);
}

const area = (r: TargetRect) => r.width * r.height;

/** Nearest target within the radius. Among equals (e.g. nested), the smallest wins. */
export function nearestTarget<T extends TargetRect>(p: Point, targets: readonly T[], radius = Infinity): T | null {
  let best: T | null = null;
  let bestD = Infinity;
  for (const t of targets) {
    const d = rectDistance(t, p);
    if (d > radius) continue;
    if (d < bestD || (d === bestD && best !== null && area(t) < area(best))) {
      best = t;
      bestD = d;
    }
  }
  return best;
}

type Span = { near: number; far: number; lo: number; hi: number };

/** A rect as seen along a direction: `near` to `far` the way of travel, `lo` to `hi` across it. */
function span(r: TargetRect, dir: Dir): Span {
  const right = r.left + r.width;
  const bottom = r.top + r.height;
  if (dir === "right") return { near: r.left, far: right, lo: r.top, hi: bottom };
  if (dir === "left") return { near: -right, far: -r.left, lo: r.top, hi: bottom };
  if (dir === "down") return { near: r.top, far: bottom, lo: r.left, hi: right };
  return { near: -bottom, far: -r.top, lo: r.left, hi: right };
}

/**
 * The stop one step from `from`. One straight ahead always wins, however far, so a row stays a row;
 * with none, the nearest off to the side, if it is more ahead than aside. Null at the edge.
 */
export function nextTarget<T extends TargetRect>(from: TargetRect, dir: Dir, targets: readonly T[], sideWeight = 3): T | null {
  const f = span(from, dir);
  const fMid = (f.near + f.far) / 2;
  const fAcross = (f.lo + f.hi) / 2;
  let best: T | null = null;
  let bestScore = Infinity;
  let bestStraight = false;
  for (const t of targets) {
    if (t.ref === from.ref) continue;
    const s = span(t, dir);
    const ahead = (s.near + s.far) / 2 - fMid;
    // Ahead: its middle and its far edge both lie beyond this one's.
    if (ahead < 1 || s.far - f.far < 1) continue;
    const gap = Math.max(0, s.near - f.far);
    const overlap = Math.min(f.hi, s.hi) - Math.max(f.lo, s.lo);
    // Straight ahead: the two share a fair part of their width. A sliver does not count.
    const straight = overlap >= Math.min(f.hi - f.lo, s.hi - s.lo) / 4;
    const side = Math.max(0, -overlap);
    if (!straight && side > 2 * ahead) continue;
    if (bestStraight && !straight) continue;
    const score = gap + (straight ? 0 : side * sideWeight) + Math.abs((s.lo + s.hi) / 2 - fAcross) * 0.01 + ahead * 0.001;
    if (score < bestScore || (straight && !bestStraight)) {
      best = t;
      bestScore = score;
      bestStraight = straight;
    }
  }
  return best;
}
