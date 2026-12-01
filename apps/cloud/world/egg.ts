// Egg's own things, as the room makes them (packages/shell): the sculpted creatures, the materials, the shapes, the
// air, and the life a roomful of creatures leads. The world is made of these and adds nothing of its own to them.
// Every path into the shell is here, so the page has one door to it and none of it brings React along.
export { makePet } from "../../../packages/shell/src/scene/objects/pets/pet.ts";
export type { Mood, Pet } from "../../../packages/shell/src/scene/objects/pets/pet.ts";
export { sculpt } from "../../../packages/shell/src/scene/objects/pets/sculpt.ts";
export { makeMaterials } from "../../../packages/shell/src/scene/objects/materials.ts";
export type { Materials } from "../../../packages/shell/src/scene/objects/materials.ts";
export { GEO } from "../../../packages/shell/src/scene/objects/geometry.ts";
export { rounded } from "../../../packages/shell/src/scene/objects/roundedBlock.ts";
export { buildMotes } from "../../../packages/shell/src/scene/motesField.ts";
export { shadowColour, shifted } from "../../../packages/shell/src/scene/shadowColour.ts";
export { SPECIES, speciesFor } from "../../../packages/shell/src/types.ts";
export type { Species } from "../../../packages/shell/src/types.ts";
export { creaturePortrait } from "../../../packages/shell/src/portraits.ts";
export { Life } from "../../../packages/shell/src/life/life.ts";
export type { Pose, Resident } from "../../../packages/shell/src/life/life.ts";
export { BALL_R } from "../../../packages/shell/src/life/ball.ts";
export { nestSpot } from "../../../packages/shell/src/life/areas.ts";
export type { Table } from "../../../packages/shell/src/life/areas.ts";
