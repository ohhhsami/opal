// Shared types for hand tracking. Plan: plan/08-pointing-and-gestures.md (E12).

/** Normalised image coordinates, 0..1. `z` uses the same scale as `x`. */
export type Landmark = { x: number; y: number; z?: number };
export type Handedness = "Left" | "Right";

export type HandObservation = {
  /** The 21 MediaPipe hand landmarks. */
  landmarks: Landmark[];
  handedness: Handedness;
  /** Confidence of the handedness label, 0..1. */
  score: number;
  /** Optional label from the model's gesture classifier, e.g. "Closed_Fist". */
  hint?: { name: string; score: number };
};

export type LandmarkFrame = { t: number; hands: HandObservation[] };
/** A recording: timed frames, `t` in ms. `aspect` is camera width / height. */
export type LandmarkTrack = { aspect?: number; frames: LandmarkFrame[] };

export type Pose = "point" | "fist" | "palm" | "none";
export type Gesture = "point" | "fist" | "two-fists" | "palm" | "none";
export type HandsStatus = "off" | "starting" | "on" | "lost" | "error";

export type Point = { x: number; y: number };
export type View = { width: number; height: number };
export type CameraProfile = { mirror: boolean; swapHands: boolean };

/** An addressable target as plain data, in viewport px. */
export type TargetRect = {
  ref: string;
  kind: string;
  label: string;
  left: number;
  top: number;
  width: number;
  height: number;
};

export type HandTarget = { ref: string; kind: string; label: string; element: Element };

export type HandsEvents = {
  /** Viewport px, smoothed, mirrored. */
  onPointer?: (p: { x: number; y: number; visible: boolean }) => void;
  /** Snapped target, after 250 ms of stability. */
  onTarget?: (t: HandTarget | null) => void;
  /** About 600 ms of dwell on one target. */
  onDwell?: (t: HandTarget) => void;
  /** After the on / off hold timers. */
  onGesture?: (g: Gesture) => void;
  /** Fist held: viewport px moved since the last call. */
  onPan?: (dx: number, dy: number) => void;
  /** Two fists: incremental factor about a viewport point. Caller clamps 0.1..4. */
  onZoom?: (factor: number, cx: number, cy: number) => void;
  onStatus?: (s: HandsStatus, detail?: string) => void;
};
