// A two-step camera setup that works out mirroring and hand swap. It can be skipped.
import { DEFAULT_PROFILE, HANDS } from "./constants.ts";
import { WRIST } from "./core/pose.ts";
import type { CameraProfile, LandmarkFrame } from "./types.ts";

/** `raise-right`: show the right hand. `move-right`: move it to your right. */
export type CalibrationStep = "raise-right" | "move-right" | "done";

export type Calibration = {
  step(): CalibrationStep;
  /** Feed raw frames, e.g. from `startHands({ onFrame })`. */
  feed(frame: LandmarkFrame): void;
  skip(): void;
};

export type CalibrationOptions = {
  onStep?: (step: CalibrationStep) => void;
  onDone: (profile: CameraProfile, skipped: boolean) => void;
  /** Confident frames needed to settle which hand is up. */
  frames?: number;
  /** How far the hand must travel, as a share of the image width. */
  travel?: number;
};

export function createCalibration(o: CalibrationOptions): Calibration {
  const need = o.frames ?? 20;
  const travel = o.travel ?? 0.15;
  let step: CalibrationStep = "raise-right";
  let rights = 0;
  let lefts = 0;
  let swapHands = false;
  let startX: number | null = null;

  function go(next: CalibrationStep) {
    step = next;
    o.onStep?.(next);
  }

  function finish(profile: CameraProfile, skipped: boolean) {
    if (step === "done") return;
    go("done");
    o.onDone(profile, skipped);
  }

  return {
    step: () => step,
    feed(frame) {
      if (step === "done" || frame.hands.length !== 1) return;
      const hand = frame.hands[0];
      if (step === "raise-right") {
        if (hand.score < HANDS.handednessMinScore) return;
        if (hand.handedness === "Right") rights++;
        else lefts++;
        if (rights + lefts < need) return;
        // The user is showing their right hand. If the model disagrees, swap.
        swapHands = lefts > rights;
        startX = hand.landmarks[WRIST].x;
        go("move-right");
        return;
      }
      const x = hand.landmarks[WRIST].x;
      if (startX === null) startX = x;
      const dx = x - startX;
      if (Math.abs(dx) < travel) return;
      // A plain camera image shows the user's right on its left: that needs mirroring.
      finish({ mirror: dx < 0, swapHands }, false);
    },
    skip() {
      finish({ ...DEFAULT_PROFILE }, true);
    },
  };
}
