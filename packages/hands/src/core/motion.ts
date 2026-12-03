// A fist's drag and two-fist zoom, as increments in viewport px.
import { HANDS, type HandsConstants } from "../constants.ts";
import type { Point } from "../types.ts";

export type Pan = { update(p: Point | null): { dx: number; dy: number } | null };

/** Feed the fist position while the fist is held, and null when it is not. */
export function createPan(c: HandsConstants = HANDS): Pan {
  let anchor: Point | null = null;
  return {
    update(p) {
      if (!p || !anchor) {
        anchor = p;
        return null;
      }
      const dx = p.x - anchor.x;
      const dy = p.y - anchor.y;
      if (Math.hypot(dx, dy) < c.panMinPx) return null;
      anchor = p;
      return { dx, dy };
    },
  };
}

export type Zoom = { update(a: Point | null, b: Point | null): { factor: number; cx: number; cy: number } | null };

/** Feed both fist positions while both are held, and nulls when they are not. */
export function createZoom(c: HandsConstants = HANDS): Zoom {
  let lastGap: number | null = null;
  return {
    update(a, b) {
      if (!a || !b) {
        lastGap = null;
        return null;
      }
      const gap = Math.max(Math.hypot(a.x - b.x, a.y - b.y), c.zoomMinGapPx);
      if (lastGap === null) {
        lastGap = gap;
        return null;
      }
      const factor = gap / lastGap;
      if (Math.abs(Math.log(factor)) < c.zoomMinStep) return null;
      lastGap = gap;
      return { factor, cx: (a.x + b.x) / 2, cy: (a.y + b.y) / 2 };
    },
  };
}
