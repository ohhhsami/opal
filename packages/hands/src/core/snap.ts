// Snapping: the pointer attaches to a nearby target and holds on to it.
import { HANDS, type HandsConstants } from "../constants.ts";
import type { Point, TargetRect } from "../types.ts";

/** 0 inside the rect, else the distance to its nearest edge. */
export function rectDistance(r: TargetRect, p: Point): number {
  const dx = Math.max(r.left - p.x, 0, p.x - (r.left + r.width));
  const dy = Math.max(r.top - p.y, 0, p.y - (r.top + r.height));
  return Math.hypot(dx, dy);
}

/** How far inside the rect the point is. Negative when outside. */
function depthInside(r: TargetRect, p: Point): number {
  return Math.min(p.x - r.left, r.left + r.width - p.x, p.y - r.top, r.top + r.height - p.y);
}

const area = (r: TargetRect) => r.width * r.height;

/** Nearest target within the radius. Among equals (e.g. nested), the smallest wins. */
export function nearestTarget<T extends TargetRect>(p: Point, targets: readonly T[], radius: number): T | null {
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

export type SnapResult<T> = {
  /** Attached right now. Drives the ring. */
  attached: T | null;
  /** Attached and unchanged for the stability delay. This is what the voice hears. */
  stable: T | null;
  attachedChanged: boolean;
  stableChanged: boolean;
};

export type Snapper<T> = { update(p: Point | null, targets: readonly T[], tMs: number): SnapResult<T> };

export function createSnapper<T extends TargetRect>(c: HandsConstants = HANDS): Snapper<T> {
  let attachedRef: string | null = null;
  let attachedSince = 0;
  let stableRef: string | null = null;
  let stable: T | null = null;

  function decide(cur: T | undefined, cand: T | null, p: Point): T | null {
    if (!cur) return cand;
    const dCur = rectDistance(cur, p);
    if (!cand || cand.ref === cur.ref) return dCur <= c.snapRadiusPx + c.snapHysteresisPx ? cur : null;
    const dCand = rectDistance(cand, p);
    // Another target must be clearly nearer before it takes over.
    if (dCur - dCand > c.snapHysteresisPx) return cand;
    // A smaller target inside the current one takes over once the pointer is well within it.
    if (dCur === 0 && dCand === 0 && area(cand) < area(cur)) {
      const need = Math.min(c.snapHysteresisPx / 2, Math.min(cand.width, cand.height) / 4);
      if (depthInside(cand, p) >= need) return cand;
    }
    return cur;
  }

  return {
    update(p, targets, tMs) {
      let next: T | null = null;
      if (p) {
        const cur = attachedRef === null ? undefined : targets.find((t) => t.ref === attachedRef);
        next = decide(cur, nearestTarget(p, targets, c.snapRadiusPx), p);
      }
      const nextRef = next ? next.ref : null;
      const attachedChanged = nextRef !== attachedRef;
      if (attachedChanged) {
        attachedRef = nextRef;
        attachedSince = tMs;
      }
      let stableChanged = false;
      if (attachedRef !== stableRef && tMs - attachedSince >= c.stabilityMs) {
        stableRef = attachedRef;
        stableChanged = true;
      }
      if (stableRef === attachedRef) stable = next;
      return { attached: next, stable, attachedChanged, stableChanged };
    },
  };
}

export type Dwell = { update(ref: string | null, p: Point, tMs: number, active: boolean): boolean };

/** Fires once per attachment, after the pointer has rested on the target. */
export function createDwell(c: HandsConstants = HANDS): Dwell {
  let ref: string | null = null;
  let anchor: Point = { x: 0, y: 0 };
  let since = 0;
  let fired = false;
  return {
    update(nextRef, p, tMs, active) {
      if (nextRef === null) {
        ref = null;
        return false;
      }
      if (nextRef !== ref) {
        ref = nextRef;
        fired = false;
        anchor = p;
        since = tMs;
        return false;
      }
      if (!active || Math.hypot(p.x - anchor.x, p.y - anchor.y) > c.dwellRadiusPx) {
        anchor = p;
        since = tMs;
        return false;
      }
      if (fired || tMs - since < c.dwellMs) return false;
      fired = true;
      return true;
    },
  };
}
