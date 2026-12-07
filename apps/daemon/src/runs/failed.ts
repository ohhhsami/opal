// What a hatchling says when its run fails: the reason in a few words when it is one the owner can act on (E16).
import { NO_AGENT, NO_MODEL, SIGNED_OUT } from "./limits.ts";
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
  if (NO_MODEL.test(e)) return `I cannot use ${model ? modelLabel(model) : "this model"} here. Pick another in Settings.`;
  // The plan has no agent at all, as Claude Free has no Claude Code.
  if (NO_AGENT.test(e)) return "Your plan does not include my agent. Change plan or model in Settings.";
  if (SIGNED_OUT.test(e) || /authenticat/i.test(e)) return "My agent is signed out. Sign in again in Settings.";
  return "Something went wrong on my side.";
}
