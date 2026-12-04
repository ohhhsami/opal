// Which creature a hatchling is. The owner can choose it, and it is kept in the hatchling's file. Left unchosen,
// it is the figure the egg's name and the hatchling's id give, so the room and the cursor always agree. Creatures made
// in this egg are handed to the shell as they arrive, so `own:<id>` draws the same everywhere (plan/37-creatures.md).
import { activeCreatureRef } from "@egg/schema/creature";
import type { CreatureDoc, CreatureRef, Definition } from "@egg/schema";
import { figureFor, forgetCreature, forgetPortrait, registerCreature, resolveCreature } from "@egg/shell";
import { getState, watchState } from "./state.ts";

export const seedOf = (definition: Definition, id: string): string => `${definition.egg.name}:${id}`;
export const speciesOf = (definition: Definition, id: string): CreatureRef => activeCreatureRef(definition.hatchlings[id]?.species ?? figureFor(seedOf(definition, id)));
/** What a reference draws as now: a made one the page does not hold yet is its stand-in. */
export const drawnAs = (definition: Definition, id: string): CreatureRef => resolveCreature(speciesOf(definition, id), seedOf(definition, id)).ref;

// Each reload of the definition is a new object: a creature is handed again only when its text changed.
let seen: Record<string, CreatureDoc> | null = null;
const held = new Map<string, string>();
function hand(): void {
  const now = getState().definition?.creatures ?? {};
  if (now === seen) return;
  seen = now;
  for (const id of [...held.keys()]) if (!now[id]) { held.delete(id); forgetCreature(id); }
  for (const [id, doc] of Object.entries(now)) {
    const text = JSON.stringify(doc);
    if (held.get(id) !== text) { const again = held.has(id); held.set(id, text); registerCreature(doc); if (again) forgetPortrait(`own:${id}`); }
  }
}
hand();
watchState(hand);
