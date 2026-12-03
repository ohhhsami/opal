// Holding still on the lit stop chooses it.
import { HANDS, type HandsConstants } from "../constants.ts";
import type { Point } from "../types.ts";

export type Dwell = {
  update(ref: string | null, p: Point, tMs: number, active: boolean): boolean;
  /** 0 to 1: how far the hold has got. 0 again once it has fired. */
  share(): number;
};

/** Fires once per stop, after the hand has rested on it. */
export function createDwell(c: HandsConstants = HANDS): Dwell {
  let ref: string | null = null;
  let anchor: Point = { x: 0, y: 0 };
  let since = 0;
  let fired = false;
  let share = 0;
  return {
    share: () => share,
    update(nextRef, p, tMs, active) {
      share = 0;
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
      if (fired) return false;
      if (tMs - since < c.dwellMs) {
        share = (tMs - since) / c.dwellMs;
        return false;
      }
      fired = true;
      return true;
    },
  };
}
