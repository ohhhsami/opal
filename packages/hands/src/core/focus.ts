// The highlight: one stop is lit, and the hand moves it a step at a time, as a TV remote does.
import { HANDS, type HandsConstants } from "../constants.ts";
import type { Point, TargetRect, View } from "../types.ts";
import { centreOf, type Dir, nearestTarget, nextTarget } from "./spatial.ts";

export type Stepper = {
  /** Feed the hand while it drives, and null when it does not. Returns the steps this move made. */
  update(hand: Point | null, stepPx: number, jumpPx: number): Dir[];
  /** How far towards the next step the hand is, -1 to 1 on each axis. */
  lean(): Point;
};

const clamp1 = (v: number) => Math.min(1, Math.max(-1, v));

/** Turns travel into steps. Each step takes the same travel, whatever lies on screen. */
export function createStepper(): Stepper {
  let anchor: Point | null = null;
  let lean: Point = { x: 0, y: 0 };
  return {
    lean: () => lean,
    update(hand, stepPx, jumpPx) {
      lean = { x: 0, y: 0 };
      // A jump is a new hand or a re-detect, not travel.
      if (!hand || !anchor || Math.hypot(hand.x - anchor.x, hand.y - anchor.y) > jumpPx) {
        anchor = hand;
        return [];
      }
      const out: Dir[] = [];
      for (;;) {
        const dx: number = hand.x - anchor.x;
        const dy: number = hand.y - anchor.y;
        const across = Math.abs(dx) >= Math.abs(dy);
        const d = across ? dx : dy;
        if (Math.abs(d) < stepPx) break;
        out.push(across ? (d > 0 ? "right" : "left") : d > 0 ? "down" : "up");
        // The step is spent, and so is the drift beside it: a slanted move does not turn into a step sideways.
        anchor = across ? { x: anchor.x + Math.sign(d) * stepPx, y: hand.y } : { x: hand.x, y: anchor.y + Math.sign(d) * stepPx };
      }
      lean = { x: clamp1((hand.x - anchor.x) / stepPx), y: clamp1((hand.y - anchor.y) / stepPx) };
      return out;
    },
  };
}

export type FocusResult<T> = {
  /** Lit right now. Drives the ring. */
  attached: T | null;
  /** Lit and unchanged for the stability delay. This is what the voice hears. */
  stable: T | null;
  attachedChanged: boolean;
  stableChanged: boolean;
  lean: Point;
};

export type FocusState<T> = {
  /** `show`: the highlight is on. `hand`: where the driving hand is, or null while it rests. */
  update(show: boolean, hand: Point | null, targets: readonly T[], view: View, tMs: number): FocusResult<T>;
};

export function createFocus<T extends TargetRect>(c: HandsConstants = HANDS): FocusState<T> {
  const stepper = createStepper();
  let ref: string | null = null;
  let last: Point | null = null;
  let since = 0;
  let stableRef: string | null = null;
  let stable: T | null = null;

  return {
    update(show, hand, targets, view, tMs) {
      const stepPx = c.stepFraction * view.width;
      const jumpPx = c.jumpFraction * view.width;
      let next: T | null = null;
      const cur = show && ref !== null ? targets.find((t) => t.ref === ref) : undefined;
      if (cur) {
        next = cur;
        for (const dir of stepper.update(hand, stepPx, jumpPx)) next = nextTarget(next, dir, targets, c.sideWeight) ?? next;
      } else {
        // Nothing lit yet: start at what the hand is nearest. What was lit has gone: go to what is nearest where it was.
        const from = show ? (last ?? hand) : null;
        next = from ? nearestTarget(from, targets) : null;
        stepper.update(null, stepPx, jumpPx);
        stepper.update(hand, stepPx, jumpPx);
      }
      // With every stop gone for a moment (a page changing), where it was is kept, to light the nearest when they are back.
      if (next) last = centreOf(next);
      else if (!show) last = null;

      const nextRef = next ? next.ref : null;
      const attachedChanged = nextRef !== ref;
      if (attachedChanged) {
        ref = nextRef;
        since = tMs;
      }
      let stableChanged = false;
      if (ref !== stableRef && tMs - since >= c.stabilityMs) {
        stableRef = ref;
        stableChanged = true;
      }
      if (stableRef === ref) stable = next;
      return { attached: next, stable, attachedChanged, stableChanged, lean: next ? stepper.lean() : { x: 0, y: 0 } };
    },
  };
}
