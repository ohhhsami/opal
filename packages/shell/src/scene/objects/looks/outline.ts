// The outline look (plan/38-figure-look.md): flat colour, a coloured line round every part, flat drawn parts
// beside the solid ones. It is the room's materials with the light taken out, and one pass that draws the line.
import { Color } from "three/webgpu";
import type { Mesh } from "three/webgpu";
import type { CreatureLook } from "@egg/schema";
import type { Materials } from "../materials.ts";
import { flatMaterials, isLined, isUnseen } from "./fill.ts";
import { hang } from "./flats.ts";
import { lineRound } from "./line.ts";
import { sharpened } from "./sharp.ts";
import type { Look } from "./look.ts";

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
      if (isUnseen(mesh.material)) mesh.visible = false;
      else if (isLined(mesh.material)) parts.push(mesh);
    });
    for (const part of parts) {
      // A sculpture's paint is given hard edges, on a copy: the felt one keeps its own.
      part.geometry = sharpened(part.geometry);
      lineRound(part, creature.group, colour, look.line.weight);
    }
    hang(creature, look, colour);
  },
};
