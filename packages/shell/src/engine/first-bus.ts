import { Euler, Quaternion, Vector3, type PerspectiveCamera } from "three";
import { ARRIVAL_S, BEATS, BUS, type Visit } from "./arrival.ts";
import { TAN_HALF_FOV } from "./constants.ts";

// The first room is bare. Start beside the bus stop while the orb goes down, then
// pull back over the furniture as the first helper steps onto the floor.
const REVEAL = BEATS.in + BEATS.door + BEATS.step * 0.45;
const pitch = 0.29;
const yaw = 0.16;
const angle = new Quaternion().setFromEuler(new Euler(-pitch, yaw, 0, "YXZ"));
const offset = new Vector3(0, 0, 1).applyQuaternion(angle);
const eye = new Vector3();

/** Blend from the stop to this frame's normal room camera, including any change in room size. */
export function frameFirstBus(camera: PerspectiveCamera, visit: Visit, seconds: number): void {
  const t = Math.max(0, Math.min(1, (seconds - REVEAL) / (ARRIVAL_S - REVEAL)));
  const close = 1 - t * t * (3 - 2 * t);
  // A little over half the width on a laptop. Keep both ends and the door in shot in portrait.
  const distance = Math.max(4.85, BUS.length / (2 * TAN_HALF_FOV * camera.aspect * 0.78));
  eye.set(visit.stop.x + 0.12, 0.54, visit.stop.z).addScaledVector(offset, distance);
  camera.position.lerp(eye, close);
  camera.position.y += 0.65 * 4 * close * (1 - close);
  camera.quaternion.slerp(angle, close);
}
