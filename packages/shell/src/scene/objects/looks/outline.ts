// The outline look (plan/38-figure-look.md): flat colour, a coloured line round every part, flat drawn parts
// beside the solid ones, swarms, hair, and blobs. It is the room's materials with the light taken out, and one pass that draws the line.
import { Color, MeshBasicNodeMaterial } from "three/webgpu";
import type { Mesh } from "three/webgpu";
import type { CreatureLook } from "@egg/schema";
import type { Materials } from "../materials.ts";
import { flatMaterials, isLined, isUnseen } from "./fill.ts";
import { hang } from "./flats.ts";
import { blobsOn } from "./blobs.ts";
import { hairOn } from "./hair.ts";
import { lineRound } from "./line.ts";
import { sharpened } from "./sharp.ts";
import { swarmOn } from "./swarm.ts";
import type { Look } from "./look.ts";

let none: MeshBasicNodeMaterial | null = null;
/** A material that draws nothing at all. */
function nothing(): MeshBasicNodeMaterial {
  if (none) return none;
  none = new MeshBasicNodeMaterial({ colorWrite: false, depthWrite: false });
  none.name = "nothing";
  none.userData.shared = true;
  return none;
}

const sets = new WeakMap<Materials, Map<string, Materials>>();

export const OUTLINE: Look = {
  materials(base, look) {
    let known = sets.get(base);
    if (!known) sets.set(base, (known = new Map()));
    const key = `${look.line.color}/${look.fill.shade}`;
    let made = known.get(key);
    if (!made) known.set(key, (made = flatMaterials(base, look)));
    return made;
  },
  dress(creature, look: CreatureLook) {
    const colour = new Color(look.line.color);
    const parts: Mesh[] = [];
    creature.group.traverse((o) => {
      const mesh = o as Mesh;
      if (!mesh.isMesh) return;
      // A bare figure is its flat parts and swarms alone: its solids are there to move them, and are not drawn.
      if (look.bare) {
        // What the rig shows again later (an eye that opens, a pen it picks up) still draws nothing.
        mesh.visible = false;
        mesh.material = nothing();
        mesh.castShadow = false;
      } else if (isUnseen(mesh.material)) mesh.visible = false;
      else if (isLined(mesh.material)) parts.push(mesh);
    });
    for (const part of parts) {
      // A sculpture's paint is given hard edges, on a copy: the felt one keeps its own.
      part.geometry = sharpened(part.geometry);
      lineRound(part, creature.group, colour, look.line.weight);
    }
    hang(creature, look, colour);
    swarmOn(creature, look, colour);
    hairOn(creature, look, colour);
    blobsOn(creature, look, colour);
  },
};
