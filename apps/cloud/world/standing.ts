// What the standing things (pillars, topics, cards, scenery) share: the test for a cell being among the loaded
// ones, and whether a thing is showing.
import type * as THREE from "three";
import type { CellRange } from "@egg/schema/world";

/** Whether a cell is in a range of cells, widened by `pad` each way. No range holds everything. */
export const within = (c: CellRange | null, cx: number, cz: number, pad = 0): boolean =>
  !c || (cx >= c.x0 - pad && cx <= c.x1 + pad && cz >= c.z0 - pad && cz <= c.z1 + pad);

/** Shown, and so is everything it hangs under. */
export function showing(object: THREE.Object3D): boolean {
  for (let o: THREE.Object3D | null = object; o; o = o.parent) if (!o.visible) return false;
  return true;
}
