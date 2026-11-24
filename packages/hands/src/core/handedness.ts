// Handedness latch: the label only flips after enough confident frames in a row.
import type { Handedness } from "../types.ts";

export type HandednessLatch = { update(label: Handedness, score: number): Handedness };

export function createHandednessLatch(flipFrames: number, minScore: number): HandednessLatch {
  let stable: Handedness | null = null;
  let against = 0;
  return {
    update(label, score) {
      if (stable === null) {
        stable = label;
        return stable;
      }
      if (label === stable) against = 0;
      else if (score >= minScore) against++;
      if (against >= flipFrames) {
        stable = label;
        against = 0;
      }
      return stable;
    },
  };
}

export function otherHand(h: Handedness): Handedness {
  return h === "Left" ? "Right" : "Left";
}
