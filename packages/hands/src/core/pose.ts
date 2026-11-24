// Reads one hand's pose (point, fist, palm) from its 21 landmarks.
import { HANDS, type HandsConstants } from "../constants.ts";
import type { Landmark, Point, Pose } from "../types.ts";

/** Landmark indices, MCP to tip, for index, middle, ring and pinky. */
export const FINGERS = [
  [5, 6, 7, 8],
  [9, 10, 11, 12],
  [13, 14, 15, 16],
  [17, 18, 19, 20],
] as const;
export const INDEX_TIP = 8;
export const WRIST = 0;
const PALM = [0, 5, 9, 13, 17];

function dist(a: Landmark, b: Landmark, aspect: number): number {
  const dz = a.z !== undefined && b.z !== undefined ? (a.z - b.z) * aspect : 0;
  return Math.hypot((a.x - b.x) * aspect, a.y - b.y, dz);
}

/** 1 for a straight finger, falling towards 0 as it curls: chord over path length. */
export function fingerStraightness(lm: Landmark[], joints: readonly number[], aspect: number): number {
  let path = 0;
  for (let i = 1; i < joints.length; i++) path += dist(lm[joints[i - 1]], lm[joints[i]], aspect);
  if (path < 1e-9) return 0;
  return dist(lm[joints[0]], lm[joints[joints.length - 1]], aspect) / path;
}

export function palmCentre(lm: Landmark[]): Point {
  let x = 0;
  let y = 0;
  for (const i of PALM) {
    x += lm[i].x;
    y += lm[i].y;
  }
  return { x: x / PALM.length, y: y / PALM.length };
}

export type PoseReader = {
  read(lm: Landmark[], aspect: number, hint?: { name: string; score: number }): Pose;
  reset(): void;
};

/** Stateful because each finger has hysteresis (index: on at 0.9, off at 0.82). */
export function createPoseReader(c: HandsConstants = HANDS): PoseReader {
  const extended = [false, false, false, false];
  const curled = [false, false, false, false];
  return {
    read(lm, aspect, hint) {
      FINGERS.forEach((joints, i) => {
        const s = fingerStraightness(lm, joints, aspect);
        extended[i] = extended[i] ? s >= c.straightOff : s >= c.straightOn;
        curled[i] = curled[i] ? s <= c.curlOff : s <= c.curlOn;
      });
      const others = Number(extended[1]) + Number(extended[2]) + Number(extended[3]);
      if (extended[0] && others === 3) return "palm";
      if (extended[0] && others <= 1) return "point";
      if (curled.every(Boolean)) return "fist";
      if (hint && hint.score >= c.hintScore) {
        if (hint.name === "Closed_Fist" && !extended[0]) return "fist";
        if (hint.name === "Open_Palm" && extended[0]) return "palm";
      }
      return "none";
    },
    reset() {
      extended.fill(false);
      curled.fill(false);
    },
  };
}
