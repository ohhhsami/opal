// Who each built-in body is (plan/51-personality.md): the personality it has unless another is chosen, and a few
// lines on how it came to be in Opal's world, told from how it looks. A figure in the world answers from these.
// Pure data: no model, no zod.
import { activeCreatureRef } from "../creature.ts";
import type { CreatureRef } from "../creature.ts";
import { personalityOf } from "../personality.ts";
import type { Personality } from "../personality.ts";
import { ANIMAL_LORE, MONSTER_LORE } from "./animals.ts";
import { FIGURE_LORE_1 } from "./figures-1.ts";
import { FIGURE_LORE_2 } from "./figures-2.ts";
import { FIGURE_LORE_3 } from "./figures-3.ts";
import { FIGURE_LORE_4 } from "./figures-4.ts";

/** As the files hold it: the personality's id, then the background. */
export type LoreRow = readonly [personality: string, lore: string];
export type CreatureLore = { personality: Personality; lore: string };

const FIGURE_LORE: Record<string, LoreRow> = { ...FIGURE_LORE_1, ...FIGURE_LORE_2, ...FIGURE_LORE_3, ...FIGURE_LORE_4 };
const LORE: Record<string, LoreRow> = { ...ANIMAL_LORE, ...MONSTER_LORE, ...FIGURE_LORE };

/** Every body that has lore, and the figures among them: the list an unchosen helper's body is drawn from. */
export const LORE_REFS: readonly CreatureRef[] = Object.keys(LORE);
export const FIGURE_LORE_REFS: readonly CreatureRef[] = Object.keys(FIGURE_LORE);

/** A built-in body's personality and background. A made body has neither. */
export function loreOf(ref: CreatureRef | null | undefined): CreatureLore | undefined {
  if (!ref) return undefined;
  const row = LORE[activeCreatureRef(ref)];
  const personality = row && personalityOf(row[0]);
  return row && personality ? { personality, lore: row[1] } : undefined;
}
