// A row above a figure lives in the same plane as its camera-facing pictures.
import * as THREE from "three";
import type { Ctx } from "./ctx.ts";

const offset = new THREE.Vector3();

/** Move along the screen without changing depth, including when looking up or down. */
export function placeAbove(ctx: Ctx, out: THREE.Vector3, base: THREE.Vector3, x: number, y: number): void {
  out.copy(base).add(offset.set(x, y, 0).applyQuaternion(ctx.camera.quaternion));
}

/** Keep the world size at a distance, with a CSS-pixel ceiling for close-ups and narrow views. */
export function overheadScale(ctx: Ctx, at: THREE.Vector3, width: number): number {
  const depth = -offset.copy(at).applyMatrix4(ctx.camera.matrixWorldInverse).z;
  const unitsPerPixel = 2 * Math.max(depth, ctx.camera.near) / (ctx.camera.projectionMatrix.elements[5]! * ctx.canvas.clientHeight);
  return Math.min(1, unitsPerPixel * 20, unitsPerPixel * ctx.canvas.clientWidth * 0.86 / width);
}
