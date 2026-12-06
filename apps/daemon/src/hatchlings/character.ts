// How a helper comes across, as the owner sets it (plan/51-personality.md): its personality and its voice. Both
// are fields of its file, written as the owner's edit. A voice that is the one its personality gives is not stored,
// and choosing a personality lets the voice follow it again.
import { assistantName, bodyOf, type Hatchling, listedPersonality, MANNER_MAX, NO_PERSONALITY, personalityFor, personalityOf, serialise, toneFor, VOICE_TONES, type VoiceTone } from "@egg/schema";
import { tidy } from "@egg/schema/world";
import { HttpError, type Router } from "../http/router.ts";
import type { Services } from "../services.ts";

const file = (h: Hatchling) => `hatchlings/${h.id}.json`;

/** The personality a helper has now, with its body taken into account. */
export function personalityNow(s: Services, h: Hatchling) {
  return personalityFor(h, bodyOf(h, s.egg.definition.egg.name));
}

/** Gives a helper a voice. Opal has none to choose. Returns what to say back. */
export async function setTone(s: Services, h: Hatchling, tone: string): Promise<string> {
  if (!(VOICE_TONES as readonly string[]).includes(tone)) throw new Error(`No such voice. One of ${VOICE_TONES.join(", ")}.`);
  if (h.kind === "first") throw new Error("Opal speaks plainly and has no voice to choose.");
  const { tone: _was, ...rest } = h;
  const fitted = toneFor(rest, bodyOf(rest, s.egg.definition.egg.name));
  await s.egg.store.userEdit([{ path: file(h), content: serialise(tone === fitted ? rest : { ...rest, tone: tone as VoiceTone }) }], `Give ${h.name ?? "the helper"} a ${tone} voice`);
  return `${assistantName(h)} now sounds ${tone}.`;
}

/**
 * Gives a helper or Opal a personality: an id, "none", or "" for the one that goes with its body (for Opal, none).
 * Its voice follows the new one, and it talks in that one's manner: words the owner wrote for the last one go.
 */
export async function setPersonality(s: Services, h: Hatchling, to: string): Promise<string> {
  const chosen = personalityOf(to);
  if (to && to !== NO_PERSONALITY && !chosen) throw new Error("No such personality.");
  const { personality: _was, tone: _voice, manner: _words, ...rest } = h;
  // Opal's own is none already: nothing is stored for it.
  const keep = chosen ? chosen.id : to === NO_PERSONALITY && h.kind !== "first" ? NO_PERSONALITY : undefined;
  const next: Hatchling = keep ? { ...rest, personality: keep } : rest;
  const now = personalityNow(s, next);
  const who = assistantName(h);
  await s.egg.store.userEdit([{ path: file(h), content: serialise(next) }], now ? `${who} is ${now.name.toLowerCase()}` : `${who} has no personality`);
  return now ? `${who} is now ${now.name.toLowerCase()}.` : `${who} now has no personality.`;
}

/**
 * How a helper or Opal talks, in the owner's own words: said in place of its personality's manner. Its name and
 * its voice stay. With no words it goes back to the manner of the list.
 */
export async function setManner(s: Services, h: Hatchling, words: string): Promise<string> {
  const said = tidy(words, MANNER_MAX);
  const { manner: _was, ...rest } = h;
  const body = bodyOf(rest, s.egg.definition.egg.name);
  // The list's own words, sent back unchanged, are nothing to keep.
  const next: Hatchling = said && said !== listedPersonality(rest, body)?.manner ? { ...rest, manner: said } : rest;
  const who = assistantName(h);
  await s.egg.store.userEdit([{ path: file(h), content: serialise(next) }], next.manner ? `Say how ${who} talks` : `${who} talks as its personality does`);
  return next.manner ? `${who} now talks that way.` : `${who} talks as its personality does again.`;
}

export function characterRoutes(r: Router, services: () => Services): void {
  const helper = (id: string) => { const h = services().egg.definition.hatchlings[id]; if (!h) throw new HttpError(404, "No such assistant"); return h; };
  const owner = (work: Promise<string>) => work.then(() => undefined, (e: Error) => { throw e instanceof HttpError ? e : new HttpError(400, e.message); });
  r.post("/api/hatchlings/:id/tone", async (c) => owner(setTone(services(), helper(c.params.id!), String((await c.body()).tone ?? ""))));
  r.post("/api/hatchlings/:id/personality", async (c) => owner(setPersonality(services(), helper(c.params.id!), String((await c.body()).personality ?? ""))));
  r.post("/api/hatchlings/:id/manner", async (c) => owner(setManner(services(), helper(c.params.id!), String((await c.body()).manner ?? ""))));
}
