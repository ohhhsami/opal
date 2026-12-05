// Creatures, with nothing of React: the door for a page that draws them itself (plan/37-creatures.md). The
// world page comes in here, and so does anything that wants one creature on a turntable.
export { makeCreature } from "./scene/objects/pets/creature.ts";
export type { CreatureOpts, Made } from "./scene/objects/pets/creature.ts";
export { animate, makePet } from "./scene/objects/pets/pet.ts";
export type { Creature, Mood, Pet } from "./scene/objects/pets/pet.ts";
export { creaturesVersion, dropCreature, forgetCreature, formOf, onCreatures, ownedCreature, packs, registerCreature, resolveCreature, sculptCreature } from "./scene/objects/pets/packs.ts";
export type { Pack, PackEntry, PackName, Resolved } from "./scene/objects/pets/packs.ts";
export { compileCreature } from "./scene/objects/pets/compile.ts";
export { inspectCreature } from "./scene/objects/pets/inspect.ts";
export { MOVE_SECONDS } from "./scene/objects/pets/moves.ts";
export { FELT } from "./scene/objects/looks/look.ts";
export { OUTLINE } from "./scene/objects/looks/outline.ts";
export type { Dressed, Look } from "./scene/objects/looks/look.ts";
export { creaturePortrait, forgetPortrait } from "./portraits.ts";
export { creatureGlb, creatureText, fileName, saveFile } from "./creature-file.ts";
export type { GlbOpts } from "./creature-file.ts";
export { readModel, REFERENCE_FILES, referenceFromFile, referenceOf } from "./creature-reference.ts";
export type { Reference } from "./creature-reference.ts";
export { describeCreature } from "./scene/objects/pets/measure.ts";
export { mountCreatureStage, ROOM_ACTIVITIES } from "./creature-stage.ts";
export type { CreatureStage, CreatureStageOpts, RoomActivity } from "./creature-stage.ts";
