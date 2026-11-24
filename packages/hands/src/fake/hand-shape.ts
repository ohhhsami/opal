// A simple flat hand, drawn from finger curls. Used to synthesise landmark tracks.
import type { Handedness, Landmark, Point } from "../types.ts";

/** Curl per finger, index to pinky: 0 is straight, 1 is fully curled. */
export type Curls = [number, number, number, number];

export const POSE_CURLS = {
  point: [0, 1, 1, 1],
  fist: [1, 1, 1, 1],
  palm: [0, 0, 0, 0],
  rest: [0.5, 0.5, 0.5, 0.5],
} satisfies Record<string, Curls>;

// Units are hand lengths. x to the right, y down, as in an image. Fingers point up.
const WRIST: Point = { x: 0, y: 0 };
const THUMB: Point[] = [
  { x: 0.12, y: -0.1 },
  { x: 0.22, y: -0.22 },
  { x: 0.28, y: -0.32 },
  { x: 0.32, y: -0.4 },
];
const FINGERS = [
  { mcp: { x: 0.1, y: -0.45 }, fan: 4, lengths: [0.2, 0.12, 0.1] },
  { mcp: { x: 0, y: -0.48 }, fan: 0, lengths: [0.22, 0.13, 0.1] },
  { mcp: { x: -0.09, y: -0.45 }, fan: -5, lengths: [0.2, 0.12, 0.1] },
  { mcp: { x: -0.17, y: -0.4 }, fan: -12, lengths: [0.15, 0.09, 0.08] },
];
const BEND_DEG = 100;

function finger(f: (typeof FINGERS)[number], curl: number): Point[] {
  const out = [f.mcp];
  let at = f.mcp;
  f.lengths.forEach((len, k) => {
    const a = ((f.fan + curl * BEND_DEG * k) * Math.PI) / 180;
    at = { x: at.x + len * Math.sin(a), y: at.y - len * Math.cos(a) };
    out.push(at);
  });
  return out;
}

function shape(curls: Curls): Point[] {
  return [WRIST, ...THUMB, ...FINGERS.flatMap((f, i) => finger(f, curls[i]))];
}

const OPEN = shape(POSE_CURLS.palm);
const PALM = [0, 5, 9, 13, 17];
const ANCHORS = {
  /** Where the index tip sits when the index is straight. */
  index: OPEN[8],
  /** The palm centre. It does not move as the fingers curl. */
  palm: {
    x: PALM.reduce((sum, i) => sum + OPEN[i].x, 0) / PALM.length,
    y: PALM.reduce((sum, i) => sum + OPEN[i].y, 0) / PALM.length,
  },
};
export type HandAnchor = keyof typeof ANCHORS;

export type HandSpec = {
  /** Normalised image point where the anchor sits. The hand moves rigidly with it. */
  aim: Point;
  /** `index`: the straight index tip (default). `palm`: the palm centre. */
  anchor?: HandAnchor;
  curls: Curls;
  side?: Handedness;
  /** Hand length as a share of the image height. */
  size?: number;
};

/** The 21 landmarks, in normalised image coordinates. */
export function handLandmarks(spec: HandSpec, aspect: number): Landmark[] {
  const size = spec.size ?? 0.22;
  const flip = spec.side === "Left" ? -1 : 1;
  const origin = ANCHORS[spec.anchor ?? "index"];
  return shape(spec.curls).map((p) => ({
    x: spec.aim.x + (flip * (p.x - origin.x) * size) / aspect,
    y: spec.aim.y + (p.y - origin.y) * size,
    z: 0,
  }));
}
