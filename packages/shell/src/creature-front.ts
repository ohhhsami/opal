// A creature seen square on from the front, as pixels: what its cursor is fitted from (plan/17-conversation.md,
// the cursor). Drawn by the same studio as the portraits, in the look it wears and with no shade on it, so whatever a creature is made
// of (solids, flat parts, hair, blobs) is in the picture, and one made tomorrow needs nothing more.
import type { CreatureDoc, CreatureRef } from "@egg/schema/creature";
import { Group } from "three/webgpu";
import { picturesOf, PICTURE_SPAN } from "./portraits.ts";
import { makeCreature } from "./scene/objects/pets/creature.ts";
import { formOf, resolveCreature } from "./scene/objects/pets/packs.ts";

/**
 * `rgba` is `size` by `size` pixels, top row first. The picture is `span` of the creature's own units across and
 * up, the creature in the middle with the floor `floor` above the bottom edge. `eyes` is where its eyes are in
 * those units (x each side of the middle, y up from the floor, their radius), or null when it has none.
 */
export type Front = { rgba: Uint8ClampedArray; size: number; span: number; floor: number; eyes: { x: number; y: number; r: number } | null };

/** The stage a cursor is drawn at: the same as a face in the rail. */
const STAGE = 2;

export async function creatureFront(what: CreatureRef | CreatureDoc, size = 128): Promise<Front> {
  const form = formOf(typeof what === "string" ? resolveCreature(what) : what, STAGE);
  const seen = await picturesOf((mats) => {
    const c = makeCreature(what, STAGE, mats);
    c.play("stand");
    c.tick(0, { busy: false, hover: false, still: true });
    c.group.scale.setScalar(1 / c.height);
    const held = new Group();
    held.add(c.group);
    return held;
  }, ["front"], size, true);
  return { rgba: seen.front.rgba, size, span: PICTURE_SPAN, floor: 0.02, eyes: form.eyes.none ? null : { x: form.eyes.x, y: form.eyes.y, r: form.eyes.r } };
}
