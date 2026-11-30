// A click in the scene: one ray from the pointer through everything that can be clicked. The highest priority wins,
// then the nearest. Nothing lights up under the pointer, and the cursor stays a hand.
import * as THREE from "three";
import type { Ctx, Pickable } from "./ctx.ts";

const ray = new THREE.Raycaster();
const pointer = new THREE.Vector2();
const hits: THREE.Intersection[] = [];

function seen(object: THREE.Object3D): boolean {
  for (let o: THREE.Object3D | null = object; o; o = o.parent) if (!o.visible) return false;
  return true;
}

/** A mesh is tried alone. A group is tried through whatever of it is showing. */
function cast(object: THREE.Object3D, alone: boolean): void {
  if (!object.visible) return;
  ray.intersectObject(object, false, hits);
  if (!alone) for (const child of object.children) cast(child, (child as THREE.Mesh).isMesh === true);
}

/** Picks what is under a point of the window. True when something was. player.ts calls this for a press and release in one place. */
export function pick(ctx: Ctx, at: { clientX: number; clientY: number }): boolean {
  const bounds = ctx.canvas.getBoundingClientRect();
  if (!bounds.width || !bounds.height) return false;
  pointer.set(((at.clientX - bounds.left) / bounds.width) * 2 - 1, -((at.clientY - bounds.top) / bounds.height) * 2 + 1);
  ray.setFromCamera(pointer, ctx.camera);
  let best: Pickable | null = null;
  let bestPriority = 0, bestDistance = 0;
  for (const p of ctx.pickables) {
    if ((p.shown && !p.shown()) || !seen(p.mesh)) continue;
    hits.length = 0;
    cast(p.mesh, (p.mesh as THREE.Mesh).isMesh === true);
    if (hits.length === 0) continue;
    const distance = Math.min(...hits.map((hit) => hit.distance));
    const priority = p.priority ?? 0;
    if (best && (priority < bestPriority || (priority === bestPriority && distance >= bestDistance))) continue;
    best = p;
    bestPriority = priority;
    bestDistance = distance;
  }
  if (!best) return false;
  best.pick();
  return true;
}

export function init(_ctx: Ctx): void {
  // Lines are thin: a ray must pass close to count.
  ray.params.Line = { threshold: 0.6 };
}
