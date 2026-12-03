// The dragging fist held still on what is lit: a press, where the app takes it as one.
import { HANDS, type HandsConstants } from "../constants.ts";
import type { Point } from "../types.ts";

export type Dwell = {
  /** Feed whether the fist is closed, and what is lit. True once, when the hold is done. */
  update(closed: boolean, ref: string | null, p: Point, tMs: number): boolean;
  /** 0 to 1: how far the hold has got. 0 again once it is done or called off. */
  share(): number;
};

export function createDwell(c: HandsConstants = HANDS): Dwell {
  let closedBefore = false;
  let on: string | null = null;
  let anchor: Point = { x: 0, y: 0 };
  let since = 0;
  let over = false;
  let share = 0;
  return {
    share: () => share,
    update(closed, ref, p, tMs) {
      share = 0;
      if (!closed) {
        closedBefore = false;
        return false;
      }
      // What the fist closed on is what it may press. Nothing lit then: nothing to press this time.
      if (!closedBefore) {
        closedBefore = true;
        on = ref;
        over = ref === null;
        anchor = p;
        since = tMs;
        return false;
      }
      if (over) return false;
      // What was lit has gone or changed, or the fist travels and so is dragging: off until it closes again.
      if (ref !== on || Math.hypot(p.x - anchor.x, p.y - anchor.y) > c.dwellRadiusPx) {
        over = true;
        return false;
      }
      if (tMs - since < c.dwellMs) {
        share = (tMs - since) / c.dwellMs;
        return false;
      }
      over = true;
      return true;
    },
  };
}
