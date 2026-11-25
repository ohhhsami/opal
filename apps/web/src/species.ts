// Which creature a hatchling is. It follows from the egg's name and the hatchling's id, so the room and the
// cursor always agree, and it is the same creature every time.
import type { Definition } from "@egg/schema";
import { type Species, speciesFor } from "@egg/shell";

export const seedOf = (definition: Definition, id: string): string => `${definition.egg.name}:${id}`;
export const speciesOf = (definition: Definition, id: string): Species => speciesFor(seedOf(definition, id));
