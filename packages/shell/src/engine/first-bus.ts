import { Euler, Quaternion, Vector3, type PerspectiveCamera } from "three";
import { BEATS, BUS, offs, visitS, type Visit } from "./arrival.ts";
import { TAN_HALF_FOV } from "./constants.ts";

// The first room is bare. Start beside the bus stop while the orb goes down, then
// pull back over the furniture as the first helper steps onto the floor.
export const FIRST_BUS_REVEAL = offs([0], true)[0]! + BEATS.step;
const WIDE = visitS([0], true);
const pitch = 0.34;
const yaw = 0.12;
const angle = new Quaternion().setFromEuler(new Euler(-pitch, yaw, 0, "YXZ"));
const offset = new Vector3(0, 0, 1).applyQuaternion(angle);
const eye = new Vector3();

function closeDistance(aspect: number): number {
  return Math.max(4.85, BUS.length / (2 * TAN_HALF_FOV * aspect * 0.72));
}

/** The stop is shared with normal visits, but the bus enters from outside the close-up's left edge. */
export function firstBusApproach(aspect: number): number {
  return closeDistance(aspect) * TAN_HALF_FOV * aspect + BUS.length / 2 + BUS.depth;
}

/** Blend from the stop to this frame's normal room camera, including any change in room size. */
export function frameFirstBus(camera: PerspectiveCamera, visit: Visit, seconds: number): void {
  const t = Math.max(0, Math.min(1, (seconds - FIRST_BUS_REVEAL) / (WIDE - FIRST_BUS_REVEAL)));
  const close = 1 - t * t * (3 - 2 * t);
  // A little over half the width on a laptop. Keep both ends and the door in shot in portrait.
  const distance = closeDistance(camera.aspect);
  eye.set(visit.stop.x + 0.2, 0.46, visit.stop.z).addScaledVector(offset, distance);
  camera.position.lerp(eye, close);
  camera.position.y += 0.65 * 4 * close * (1 - close);
  camera.quaternion.slerp(angle, close);
}
