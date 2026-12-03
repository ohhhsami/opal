// @egg/hands: camera hand tracking that drives a pointer and a few gestures.
// Plan: plan/08-pointing-and-gestures.md. Serves E12.

export { startHands } from "./start.ts";
export type { HandsHandle, StartHandsOptions } from "./start.ts";
export type {
  CameraProfile,
  Gesture,
  HandObservation,
  Handedness,
  HandsEvents,
  HandsStatus,
  HandTarget,
  Landmark,
  LandmarkFrame,
  LandmarkTrack,
  Point,
  Pose,
  TargetRect,
  View,
} from "./types.ts";

export { DEFAULT_ASPECT, DEFAULT_POINT_HAND, DEFAULT_PROFILE, HANDS } from "./constants.ts";
export type { HandsConstants } from "./constants.ts";

// Assets: the app serves `packages/hands/assets` at HANDS_ASSET_BASE.
export { HANDS_ASSET_BASE, HANDS_MODEL_FILE, HANDS_WASM_DIR, HANDS_WASM_FILES, handsAssetUrls } from "./assets.ts";

// Fake-hand driver: `?hands=fake`.
export { handsDriverFromUrl } from "./flags.ts";
export type { HandsDriver } from "./flags.ts";
export { createRecorder, playTrack, runTrack } from "./fake/play.ts";
export { concatTracks, demoTrack, synth, synthFist, synthGrab, synthHover, synthTwoFists } from "./fake/synth.ts";
export type { Synth, SynthHand, SynthOptions, SynthPose } from "./fake/synth.ts";

// Camera profile and its short setup.
export { defaultProfile, loadProfile, saveProfile } from "./profile.ts";
export { createCalibration } from "./calibration.ts";
export type { Calibration, CalibrationOptions, CalibrationStep } from "./calibration.ts";

// Overlay and DOM targets.
export { createHandsOverlay } from "./dom/overlay.ts";
export type { HandsOverlay } from "./dom/overlay.ts";
export { ADDRESS_SELECTOR, collectTargets, CONTROL_SELECTOR, TARGET_SELECTOR } from "./dom/targets.ts";

// The pure pipeline, for tests and for callers that bring their own frames.
export { createEngine } from "./core/engine.ts";
export type { Engine, EngineEvents, EngineOptions } from "./core/engine.ts";
export { createMedian3, createOneEuro } from "./core/filters.ts";
export { createHandednessLatch } from "./core/handedness.ts";
export { createHold } from "./core/hold.ts";
export { createPan, createZoom } from "./core/motion.ts";
export { createPointerMapper, fromView, toView } from "./core/pointer.ts";
export { createPoseReader, fingerStraightness, palmCentre } from "./core/pose.ts";
export { createDwell } from "./core/dwell.ts";
export { createFocus, createStepper } from "./core/focus.ts";
export { centreOf, nearestTarget, nextTarget, rectDistance } from "./core/spatial.ts";
export type { Dir } from "./core/spatial.ts";
export { createHandTracker } from "./core/tracker.ts";
