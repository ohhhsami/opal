// What the standing things (pillars, topics, cards, scenery) share: one store of soft glows, the test for a cell
// being among the loaded ones, and the little that is asked of every see-through mesh.
import * as THREE from "three";
import type { CellRange } from "@egg/schema/world";
import { glowTexture } from "./draw.ts";

export type Flat = THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;

const glows = new Map<string, THREE.CanvasTexture>();
/** A soft glow, drawn once for each set of colours. Freed textures are sent again when next used. */
export function glow(fill: string, stroke: string, halo: string): THREE.CanvasTexture {
  const key = `${fill}|${stroke}|${halo}`;
  let texture = glows.get(key);
  if (!texture) glows.set(key, (texture = glowTexture(fill, stroke, halo)));
  return texture;
}

/** Whether a cell is in a range of cells, widened by `pad` each way. No range holds everything. */
export const within = (c: CellRange | null, cx: number, cz: number, pad = 0): boolean =>
  !c || (cx >= c.x0 - pad && cx <= c.x1 + pad && cz >= c.z0 - pad && cz <= c.z1 + pad);

/** Shown, and so is everything it hangs under. */
export function showing(object: THREE.Object3D): boolean {
  for (let o: THREE.Object3D | null = object; o; o = o.parent) if (!o.visible) return false;
  return true;
}

/** A flat, unlit, see-through mesh: what nearly everything standing in the world is made of. */
export function flat(geometry: THREE.BufferGeometry, colour: string, opacity: number, opts: { fog?: boolean; side?: THREE.Side; depthWrite?: boolean } = {}): Flat {
  return new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ color: new THREE.Color(colour), transparent: true, opacity, fog: opts.fog ?? false, side: opts.side ?? THREE.FrontSide, depthWrite: opts.depthWrite ?? true }));
}

/** The stand-in for a pillar too far to draw is used past this. */
export const PILLAR_FAR = 2184;
