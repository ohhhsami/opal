// What a look is (plan/37-creatures.md): the materials a creature is made with, and one pass over the finished
// creature. A look never changes how a creature is built or moves. The figure-look work owns this folder.
import type { Group, Object3D } from "three/webgpu";
import type { CreatureAnchor, CreatureLook } from "@egg/schema";
import type { Materials } from "../materials.ts";

/** A finished creature, as a look sees it: the whole of it, and the places a flat part can hang from. */
export type Dressed = { group: Group; anchors: Partial<Record<CreatureAnchor, Object3D>> };

export type Look = {
  /** The materials to build the creature with, from the room's own. */
  materials(base: Materials, look: CreatureLook): Materials;
  /** Run once on the finished creature: adds what the look draws round or on it. */
  dress(creature: Dressed, look: CreatureLook): void;
};

/** The room's own look: its materials as they are, and nothing added. */
export const FELT: Look = { materials: (base) => base, dress: () => {} };
