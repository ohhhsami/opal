// Which look a creature wears when nobody says (plan/37-creatures.md): the one its own document asks for. One of
// the ten and a Monster say nothing, and are felt.
import type { CreatureDoc } from "@egg/schema/creature";
import type { Look } from "./look.ts";
import { OUTLINE } from "./outline.ts";

export const wornBy = (doc: CreatureDoc | undefined): Look | undefined => (doc?.look.style === "outline" ? OUTLINE : undefined);
