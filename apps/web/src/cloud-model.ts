import type { CloudModel } from "@egg/schema";

export const CLOUD_CHOICES = [
  { id: "claude", label: "Claude", agent: "claude", access: "subscription" },
  { id: "chatgpt", label: "ChatGPT", agent: "codex", access: "subscription" },
  { id: "anthropic", label: "Anthropic API", agent: "claude", access: "key" },
  { id: "openai", label: "OpenAI API", agent: "codex", access: "key" },
] as const satisfies readonly (CloudModel & { id: string; label: string })[];

export function cloudChoice(id: string) {
  const chosen = CLOUD_CHOICES.find(choice => choice.id === id);
  if (!chosen) throw new Error("Unknown cloud model");
  return { cloudAgent: chosen.agent, cloudAccess: chosen.access };
}
