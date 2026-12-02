// Any creature, from a reference or a document, in any look (plan/37-creatures.md). The ten, the Monsters and
// the made ones all come through here and come out the same thing: a body that lives by its mood, plays a move
// by name, and has places to hang things from.
import { clampLook } from "@egg/schema/creature-look";
import type { CreatureLook } from "@egg/schema/creature-look";
import type { CreatureDoc, CreatureRef } from "@egg/schema/creature";
import type { Look } from "../looks/look.ts";
import { wornBy } from "../looks/worn.ts";
import type { Materials } from "../materials.ts";
import { resolveCreature, sculptCreature } from "./packs.ts";
import { animate } from "./pet.ts";
import type { Creature } from "./pet.ts";
import { buildRig } from "./rig.ts";

/**
 * `look` draws it: left out, it is the one its own document asks for, and felt when it asks for none. `lookDoc` is what that look is told, when it is not the document's own.
 * `phase` keeps a roomful out of step. `seed` picks the stand-in for a reference the page does not have.
 */
export type CreatureOpts = { look?: Look; lookDoc?: CreatureLook; phase?: number; seed?: string };
/** `ref` is what it turned out to be, and `known` false when that is a stand-in for something the page lacks. */
export type Made = Creature & { ref: CreatureRef; known: boolean };

/** `stage` is 1 (newly hatched) to 4 (soaring). */
export function makeCreature(what: CreatureRef | CreatureDoc, stage: number, mats: Materials, opts: CreatureOpts = {}): Made {
  const found = typeof what === "string" ? resolveCreature(what, opts.seed) : { ref: what.id ? `own:${what.id}` : "", pack: "Yours" as const, from: "made" as const, known: true, doc: what };
  const lookDoc = opts.lookDoc ?? found.doc?.look ?? clampLook(undefined);
  const look = opts.look ?? wornBy(found.doc);
  const made = sculptCreature(found, stage);
  const creature = animate(buildRig(made, stage, look ? look.materials(mats, lookDoc) : mats), opts.phase);
  look?.dress({ group: creature.group, anchors: creature.anchors }, lookDoc);
  return { ...creature, ref: found.ref, known: found.known };
}
