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
/** `fist`: the pointing hand moves the highlight. `hover`: the acting hand, open, moves it. `grab`: its fist acts. */
export type Gesture = "fist" | "hover" | "grab" | "two-fists" | "palm" | "none";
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

/**
 * What the highlight is on. `addressed` is false for a plain control with no address of its own or
 * around it: `ref` is then only a key, and there is nothing for the voice to hear.
 */
export type HandTarget = { ref: string; kind: string; label: string; element: Element; addressed: boolean };

export type HandsEvents = {
  /** Viewport px: the middle of the lit stop. With nothing to light, where the fist is. */
  onPointer?: (p: { x: number; y: number; visible: boolean }) => void;
  /** The lit stop, after 250 ms of stability. */
  onTarget?: (t: HandTarget | null) => void;
  /** How far towards the next step the fist is, -1 to 1 on each axis. */
  onLean?: (x: number, y: number) => void;
  /** After the on / off hold timers. */
  onGesture?: (g: Gesture) => void;
  /** The dragging hand's fist closed. `t` is what was lit at that moment: the thing to carry, if it can be. */
  onGrab?: (t: HandTarget | null) => void;
  /** While it stays closed: viewport px moved since the last call. */
  onPan?: (dx: number, dy: number) => void;
  /** It opened, or left. */
  onRelease?: () => void;
  /** How far a hold of the dragging fist on what is lit has got, 0 to 1. */
  onHolding?: (share: number) => void;
  /** The dragging fist stayed closed and still on what is lit, for about 700 ms. Once per closing. */
  onHold?: (t: HandTarget) => void;
  /** Two fists: incremental factor about a viewport point. Caller clamps 0.1..4. */
  onZoom?: (factor: number, cx: number, cy: number) => void;
  onStatus?: (s: HandsStatus, detail?: string) => void;
};
