// What a hatchling says when its run fails: the reason in a few words when it is one the owner can act on (E16).
import { modelLabel } from "./models.ts";

/** A limit on the owner's agent subscription: it says when it resets. */
const LIMIT = /hit your (?:[\w.-]+ )?limit(?:[^·]*·\s*resets ([^.(]+?)(?:\s*\(|\.|$))?/i;

export function failedLine(error: string | undefined, model?: string | null): string {
  const e = error ?? "";
  const limit = LIMIT.exec(e);
  // The limit is the model's, not the agent's: it says which, so another model is known to still work.
  const whose = model ? `${modelLabel(model)}'s` : "My agent's";
  // Codex says when in other words: "try again at Dec 12th, 2026 12:31 PM".
  const until = limit?.[1] ?? (limit ? /try again at ([^.\n]+)/i.exec(e)?.[1] : undefined);
  if (limit) return until ? `${whose} usage limit is reached until ${until.trim()}. Switch the model in Settings.` : `${whose} usage limit is reached. Switch the model in Settings.`;
  // The agent has no such model, or this account may not use it.
  if (/issue with the selected model|model.{0,40}(?:does not exist|not found|not supported|do not have access)/i.test(e)) return `I cannot use ${model ? modelLabel(model) : "this model"} here. Pick another in Settings.`;
  if (/not (?:signed|logged) in|authenticat|invalid api key|401/i.test(e)) return "My agent is signed out. Sign in again in Settings.";
  return "Something went wrong on my side.";
}
