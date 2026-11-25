import { Quaternion, Vector3 } from "three";

/** Where a panel is: centre, facing, world units per CSS px, how visible it is, and how out of focus (blur in CSS px). */
export type Pose = { pos: Vector3; quat: Quaternion; scale: number; opacity: number; dim: number; blur: number };

export const makePose = (): Pose => ({ pos: new Vector3(), quat: new Quaternion(), scale: 1, opacity: 0, dim: 0, blur: 0 });

export function copyPose(out: Pose, from: Pose): Pose {
  out.pos.copy(from.pos);
  out.quat.copy(from.quat);
  out.scale = from.scale;
  out.opacity = from.opacity;
  out.dim = from.dim;
  out.blur = from.blur;
  return out;
}

/** `move` drives place and size, `fade` drives opacity and dim. Reduced motion sets move to 1. */
export function mixPose(out: Pose, a: Pose, b: Pose, move: number, fade: number): Pose {
  out.pos.lerpVectors(a.pos, b.pos, move);
  out.quat.slerpQuaternions(a.quat, b.quat, move);
  out.scale = a.scale + (b.scale - a.scale) * move;
  out.opacity = a.opacity + (b.opacity - a.opacity) * fade;
  out.dim = a.dim + (b.dim - a.dim) * fade;
  out.blur = a.blur + (b.blur - a.blur) * fade;
  return out;
}

/** Ease out, no overshoot. */
export const easeOut = (t: number): number => 1 - Math.pow(1 - Math.min(1, Math.max(0, t)), 3);

export const samePose = (a: Pose, b: Pose): boolean =>
  a.pos.distanceToSquared(b.pos) < 1e-10 &&
  Math.abs(a.quat.dot(b.quat)) > 1 - 1e-9 &&
  Math.abs(a.scale - b.scale) < 1e-9 &&
  a.opacity === b.opacity &&
  a.dim === b.dim &&
  a.blur === b.blur;
