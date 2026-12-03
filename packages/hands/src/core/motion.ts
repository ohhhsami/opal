// Two-fist zoom, as increments about a viewport point.
import { HANDS, type HandsConstants } from "../constants.ts";
import type { Point } from "../types.ts";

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
