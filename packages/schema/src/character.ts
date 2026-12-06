// How a helper comes across (plan/51-personality.md): its body, the personality that goes with the body unless
// another was chosen, and the voice that goes with the personality unless a voice was chosen. Opal has no body
// and, until one is chosen, no personality: it speaks plainly.
import { activeCreatureRef, unchosenFigure } from "./creature.ts";
import type { CreatureRef } from "./creature.ts";
import { FIGURE_LORE_REFS, loreOf } from "./creature-lore/index.ts";
import { DEFAULT_TONE } from "./hatchling.ts";
import type { VoiceTone } from "./hatchling.ts";
import { NO_PERSONALITY, personalityOf } from "./personality.ts";
import type { Personality } from "./personality.ts";

type Helper = { id?: string; kind?: string; species?: string; tone?: VoiceTone; personality?: string; manner?: string };

/** The seed an unchosen body comes from: the same for a helper wherever it is drawn. */
export const bodySeed = (eggName: string, id: string): string => `${eggName}:${id}`;

/** The body a helper has: the one chosen, or the figure its seed gives. */
export function bodyOf(h: Helper | undefined, eggName: string): CreatureRef {
  return activeCreatureRef(h?.species ?? unchosenFigure(bodySeed(eggName, h?.id ?? ""), FIGURE_LORE_REFS));
}

/** What a helper's file says about personality: "chosen" an id, "none" asked for none, "fitted" left to its body. */
export function personalityChoice(h: Helper | undefined): "chosen" | "none" | "fitted" {
  if (h?.personality === NO_PERSONALITY) return "none";
  return personalityOf(h?.personality) ? "chosen" : "fitted";
}

/** The one of the list a helper has, before any words of the owner's. A made body, and Opal, fit none. */
export function listedPersonality(h: Helper | undefined, body?: CreatureRef | null): Personality | undefined {
  if (h?.personality === NO_PERSONALITY) return undefined;
  const chosen = personalityOf(h?.personality);
  if (chosen) return chosen;
  return h?.kind === "first" ? undefined : loreOf(body)?.personality;
}

/**
 * The personality a helper has. `body` is its body's reference. Where the owner wrote how it talks, those words
 * are its manner: under the name and voice of the one it had, or as one of its own when it had none.
 */
export function personalityFor(h: Helper | undefined, body?: CreatureRef | null): Personality | undefined {
  const listed = listedPersonality(h, body);
  const words = h?.manner?.trim();
  if (!words) return listed;
  return { ...(listed ?? { id: "own", name: "Own", family: "warm", tone: DEFAULT_TONE }), manner: words, own: true };
}

/** How a helper's voice sounds: the tone chosen, or its personality's, or cute. Opal's is always plain. */
export function toneFor(h: Helper | undefined, body?: CreatureRef | null): VoiceTone {
  if (h?.kind === "first") return "plain";
  return h?.tone ?? personalityFor(h, body)?.tone ?? DEFAULT_TONE;
}

/** The line a model is given so that it speaks in a personality. Empty when there is none. */
export function mannerLine(p: Personality | undefined): string {
  if (!p) return "";
  const who = p.own ? `How you come across, in your owner's words: ${/[.!?]$/.test(p.manner) ? p.manner : `${p.manner}.`}` : `Your personality is ${p.name.toLowerCase()}. ${p.manner}`;
  return `${who} Talk the way a real person like that does, opinions and small faults included, with no filler or flattery, and never name the trait. It shapes how you talk to the owner, never what is true or what you do. What you make stays plain: pages, records, files and anything sent to other people.`;
}
