import type { CloudAgent } from "./cloud.ts";

// Only a failed model run counts. An app response can mention quotas even when the run succeeded.
export function modelQuotaLabel(report?: string | null): string | undefined {
  const failure = /^(?:My computer could not finish\.\s*)?(?:failed|error):\s*([\s\S]+)$/i.exec(report?.trim() ?? "")?.[1];
  if (!failure) return;
  if (/^(?:The OpenAI API key in Opal Settings has reached its quota|OpenAI API quota exceeded)\b/i.test(failure)) return "OpenAI API quota reached";
  if (/^The ChatGPT account signed in on this helper’s computer has reached its quota\./i.test(failure)) return "ChatGPT usage limit reached";
  if (/\bcredit balance is too low to access the Anthropic API\b/i.test(failure)) return "Anthropic API credits exhausted";
  if (/^(?:Quota exceeded(?:[.]\s*(?:Check your plan and billing details[.]?)?)?$|You exceeded your current quota|insufficient_quota\b)/i.test(failure)) return "Model quota reached";
}

/** What ran out, when the label names it: the agent, and whether it paid by key. A generic failure names neither. */
export function modelQuotaAccess(label?: string): { agent: CloudAgent; key: boolean } | undefined {
  if (label === "OpenAI API quota reached") return { agent: "codex", key: true };
  if (label === "ChatGPT usage limit reached") return { agent: "codex", key: false };
  if (label === "Anthropic API credits exhausted") return { agent: "claude", key: true };
}
