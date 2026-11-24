import { Matrix4, Vector3 } from "three";
import type { PerspectiveCamera } from "three";
import type { Pose } from "./pose.ts";
import type { View } from "./sizing.ts";

const model = new Matrix4();
const local = new Matrix4();
const viewport = new Matrix4();
const scale = new Vector3();
const out = new Matrix4();

/**
 * The matrix that carries a panel's own CSS px (origin top left) to CSS px in the room's box,
 * through the camera. It serves both the CSS 3D path (as `matrix3d`) and HTML-in-Canvas hit testing.
 * Returns null when the panel is behind the camera.
 */
export function panelMatrix(pose: Pose, w: number, h: number, camera: PerspectiveCamera, view: View): number[] | null {
  model.compose(pose.pos, pose.quat, scale.set(pose.scale, pose.scale, pose.scale));
  local.makeScale(1, -1, 1).multiply(out.makeTranslation(-w / 2, -h / 2, 0));
  viewport.set(view.w / 2, 0, 0, view.w / 2, 0, -view.h / 2, 0, view.h / 2, 0, 0, 0, 0, 0, 0, 0, 1);
  out.copy(viewport).multiply(camera.projectionMatrix).multiply(camera.matrixWorldInverse).multiply(model).multiply(local);
  const e = out.elements;
  const wAtOrigin = e[15]!;
  const wAtCentre = e[3]! * (w / 2) + e[7]! * (h / 2) + wAtOrigin;
  if (wAtCentre <= 0.05 || wAtOrigin <= 0.01) return null;
  const m = new Array<number>(16);
  for (let i = 0; i < 16; i++) m[i] = e[i]! / wAtOrigin;
  // Flatten depth: the element stays in its own plane.
  m[2] = m[6] = m[14] = 0;
  m[8] = m[9] = m[11] = 0;
  m[10] = 1;
  return m;
}

export const matrix3d = (m: number[]): string => `matrix3d(${m.map((v) => +v.toFixed(7)).join(",")})`;
