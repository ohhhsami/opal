// Decide before the current helper starts work. Only a clear mismatch earns an interruption.
import type { Definition } from "@egg/schema";
import type { Judge } from "../judges/index.ts";

export async function voiceTopic(def: Definition, judge: Judge, from: string, text: string, previous = ""): Promise<string | null> {
  const current = def.hatchlings[from];
  if (!current || current.kind === "first" || !text.trim()) return null;
  const helpers = Object.values(def.hatchlings).filter(h => h.kind !== "first").map(h => ({
    id: h.id, name: h.name, job: h.job,
    module: def.egg.modules.find(m => m.id === h.module)?.name ?? h.module,
  }));
  const answers = await Promise.race([
    judge(JSON.stringify({ speaker: from, helpers, previous: previous.slice(-700), request: text.slice(0, 4000) }), [{
      type: "choice", name: "speaker",
      instructions: "Who clearly owns the new spoken request? Stay with the speaker for follow-ups, ordinary conversation, overlapping jobs or uncertainty. Offer another helper only for a clear new topic in their job. Choose Opal if clearly outside the speaker’s job and there is no single suitable helper.",
      choices: [
        ...helpers.map(h => ({ value: h.id, description: h.job })),
        { value: "h_first", description: "Opal coordinates work across helpers and takes new topics without an owner." },
      ],
    }]).catch(() => null),
    new Promise<null>(resolve => setTimeout(() => resolve(null), 2200).unref()),
  ]);
  const a = answers?.find(a => a.name === "speaker");
  if (a?.type === "choice") return a.confidence >= 0.8 && a.choice !== from && Object.hasOwn(def.hatchlings, a.choice) ? a.choice : null;

  // With no decision service, recognise an explicitly mentioned module conservatively.
  const words = (s: string) => " " + s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim() + " ";
  const said = words(text);
  const matches = helpers.filter(h => h.module && said.includes(words(h.module)));
  return matches.length === 1 && matches[0]!.id !== from ? matches[0]!.id : null;
}
