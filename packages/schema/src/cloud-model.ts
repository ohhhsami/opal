// Model access belongs to a helper's cloud computer. A provider can have both kinds at once.
import type { CloudAgent } from "./cloud.ts";

export type CloudAccess = "subscription" | "key";
export type CloudModel = { agent: CloudAgent; access: CloudAccess };
export const CLI_ACCOUNT = { codex: "ChatGPT (Codex CLI)", claude: "Claude (Claude Code CLI)" };
export const API_KEY = { codex: "OpenAI API key", claude: "Anthropic API key" };

export function modelAccessPrompt(name: string, { agent, access }: CloudModel): string {
  return access === "key" ? `Add an ${API_KEY[agent]} in Settings → Helpers for ${name}’s cloud computer.`
    : `Sign in to ${CLI_ACCOUNT[agent]} on ${name}’s cloud computer.`;
}
