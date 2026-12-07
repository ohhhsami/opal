// Thinking paid by use (plan/48-onboarding.md, the API card): helpers run on the owner's own key, the Anthropic
// key for Claude Code and the OpenAI key for Codex, instead of a subscription's sign-in. Only when chosen: with a
// subscription chosen, keys stay out of the helpers' way, so the plan is what pays.
import { loadKeys, loadSettings } from "../config.ts";

export type Maker = "claude" | "codex";

/** The environment a maker's program runs with when thinking is by key, or nothing. */
export function keyEnv(maker: Maker): Record<string, string> {
  if (!loadSettings().byKey) return {};
  const keys = loadKeys();
  if (maker === "claude") return keys.anthropic ? { ANTHROPIC_API_KEY: keys.anthropic } : {};
  return keys.openai ? { OPENAI_API_KEY: keys.openai, CODEX_API_KEY: keys.openai } : {};
}

/** The maker that thinks by key: Anthropic's key first, as Claude carries on to the cloud computer. */
export function keyedAgent(keys: { anthropic?: string; openai?: string }): Maker {
  return keys.anthropic || !keys.openai ? "claude" : "codex";
}
