// Which creature a hatchling is. The owner can choose it, and it is kept in the hatchling's file. Left unchosen,
// it follows from the egg's name and the hatchling's id, so the room and the cursor always agree.
import type { Definition } from "@egg/schema";
import { type Species, speciesFor } from "@egg/shell";

export const seedOf = (definition: Definition, id: string): string => `${definition.egg.name}:${id}`;
export const speciesOf = (definition: Definition, id: string): Species => definition.hatchlings[id]?.species ?? speciesFor(seedOf(definition, id));
