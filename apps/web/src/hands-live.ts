// What the hands sheet shows of the camera. Kept apart from the camera code, so app state can hold it.
import type { CalibrationStep, Gesture, HandsStatus } from "@egg/hands";

export type HandsLive = {
  status: HandsStatus;
  /** Why it stopped, when it did. */
  detail: string | null;
  gesture: Gesture;
  /** A hand is in the picture right now. */
  seen: boolean;
  camera: string | null;
  /** False the first time a camera is used, until its short setup is done or skipped. */
  known: boolean;
  mirror: boolean;
  step: CalibrationStep | null;
};
export const HANDS_OFF: HandsLive = { status: "off", detail: null, gesture: "none", seen: false, camera: null, known: true, mirror: true, step: null };
