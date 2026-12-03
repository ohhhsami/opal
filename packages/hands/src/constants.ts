// Starting constants from plan/08-pointing-and-gestures.md. Tune by feel.

export const HANDS = {
  /** Detect at most this often. */
  detectIntervalMs: 28,
  camera: { width: 1280, height: 720 },

  landmarkFilter: { minCutoff: 2, beta: 8, dCutoff: 4 },
  pointerFilter: { minCutoff: 1, beta: 0.006, dCutoff: 1.5 },
  deadZonePx: 4,
  /** A move larger than this share of the view width re-anchors the pointer. */
  jumpFraction: 0.25,
  reachGain: 1.18,

  holdOnMs: 140,
  holdOffMs: 120,
  lostGraceMs: 200,
  /** The highlight stays this long after the fist opens, so speech can follow. */
  focusLingerMs: 800,

  straightOn: 0.9,
  straightOff: 0.82,
  /** A finger counts as curled below `curlOn`, until it passes `curlOff`. */
  curlOn: 0.62,
  curlOff: 0.72,
  /** Minimum score for the model's own gesture label to break a tie. */
  hintScore: 0.6,

  handednessFlipFrames: 15,
  handednessMinScore: 0.8,
  /** Largest wrist move, in image widths, that still counts as the same hand. */
  matchDistance: 0.3,

  /** How far the fist travels for one step of the highlight, as a share of the view width. */
  stepFraction: 0.06,
  /** What a px to the side costs against a px ahead, when choosing the next stop. */
  sideWeight: 3,
  stabilityMs: 250,

  /** The dragging fist, closed on what is lit and held this still for this long, presses it. */
  dwellMs: 700,
  dwellRadiusPx: 32,

  panMinPx: 1,
  /** Two fists zoom only if they closed within this of each other. Further apart, each hand does its own job. */
  zoomTogetherMs: 500,
  zoomMinGapPx: 24,
  zoomMinStep: 0.004,
};

export type HandsConstants = typeof HANDS;

export const DEFAULT_PROFILE = { mirror: true, swapHands: false };
/** The hand whose fist moves the highlight. The other one's fist drags. */
export const DEFAULT_POINT_HAND = "Right" as const;
export const DEFAULT_ASPECT = HANDS.camera.width / HANDS.camera.height;
