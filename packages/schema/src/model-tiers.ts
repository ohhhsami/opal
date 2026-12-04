// Which model a run thinks with (plan/05-agent-runtime.md, "Model choice"). The owner, 2026-12-04: Opal keeps one
// model, Opus by default. A helper's follows the work: a clear instruction Haiku, some thinking Sonnet, real thinking
// Opus, a complex application or website Fable, asked first. Codex the same, in OpenAI's names.
// A setting is a tier word, so it keeps its meaning when the agent changes, or a model id, which is used as it is.

export type Tier = "low" | "medium" | "high" | "max";
export const TIERS: readonly Tier[] = ["low", "medium", "high", "max"];

export const LADDER: Record<"claude" | "openai", Record<Tier, string>> = {
  claude: { low: "claude-haiku-5-5", medium: "claude-sonnet-5-5", high: "claude-opus-5-5", max: "claude-fable-5-2" },
  openai: { low: "gpt-6-luna", medium: "gpt-6.1-terra", high: "gpt-6.2-sol", max: "gpt-6.2-astra" },
};

/**
 * The vendors Egg can think with, in the order a limit falls back across them. A new one is a ladder, a row here
 * and its agent's driver.
 */
export const VENDORS = [{ family: "claude", agent: "claude", name: "Claude" }, { family: "openai", agent: "codex", name: "Codex" }] as const;
export type Vendor = (typeof VENDORS)[number]["family"];

/** Which vendor a model is from, by its name. */
export function vendorOf(model: string | null | undefined): Vendor | null {
  const m = (model ?? "").toLowerCase();
  return /claude|haiku|sonnet|opus|fable|mythos/.test(m) ? "claude" : /gpt|luna|terra|astra|\bsol\b|-sol/.test(m) ? "openai" : null;
}

/** A model's family name, the word a limit names it by: opus, fable, sol. */
export function lineOf(model: string | null | undefined): string | null {
  return /(haiku|sonnet|opus|fable|mythos|luna|terra|sol|astra)/.exec((model ?? "").toLowerCase())?.[1] ?? null;
}

/** The family of models an agent offers. Any other ACP agent has no ladder: its own model is left alone. */
export function familyOf(agent: string): Vendor | null {
  return VENDORS.find((v) => v.agent === agent)?.family ?? null;
}

/** Each tier's model family, as the owner says it, for Claude and for OpenAI. */
export const TIER_NAMES: Record<"claude" | "openai", Record<Tier, string>> = {
  claude: { low: "Haiku", medium: "Sonnet", high: "Opus", max: "Fable" },
  openai: { low: "Luna", medium: "Terra", high: "Sol", max: "Astra" },
};

export const isTier = (v: unknown): v is Tier => typeof v === "string" && (TIERS as readonly string[]).includes(v);

/** A setting as the model the agent is asked for: a tier on the agent's ladder, or an id as it is. */
export function modelFor(agent: string, setting: string | null | undefined): string | null {
  if (!setting || setting === "auto") return null;
  if (!isTier(setting)) return setting;
  const family = familyOf(agent);
  return family ? LADDER[family][setting] : null;
}

/** Which tier a model is on, by its family name. */
export function tierOf(model: string | null | undefined): Tier | null {
  const m = (model ?? "").toLowerCase();
  if (/haiku|luna/.test(m)) return "low";
  if (/sonnet|terra/.test(m)) return "medium";
  if (/opus|\bsol\b|-sol/.test(m)) return "high";
  if (/fable|mythos|astra/.test(m)) return "max";
  return null;
}

/** A model as a person says it: claude-opus-5-5 is Opus 5.5, gpt-6.2-sol is Sol 6.2. */
export function modelLabel(model: string): string {
  const c = /^claude-([a-z]+)-(\d+)-(\d+)/.exec(model);
  if (c) return `${c[1]![0]!.toUpperCase()}${c[1]!.slice(1)} ${c[2]}.${c[3]}`;
  const o = /^gpt-(\d+(?:\.\d+)?)-([a-z]+)/.exec(model);
  if (o) return `${o[2]![0]!.toUpperCase()}${o[2]!.slice(1)} ${o[1]}`;
  return model;
}

/** Opal's model: its own file, else the setting, else Opus (or Sol). Never the agent's own default. */
export function chiefModel(agent: string, own: string | null | undefined, setting: string | null | undefined): string | null {
  return modelFor(agent, own) ?? modelFor(agent, setting) ?? modelFor(agent, "high");
}

/**
 * A helper's model for this work. Its own file or a fixed setting wins; otherwise the tier of the work.
 * `fixed` says the owner chose it, so it is never asked about.
 */
export function helperModel(agent: string, own: string | null | undefined, setting: string | null | undefined, tier: Tier): { model: string | null; fixed: boolean } {
  const chosen = modelFor(agent, own) ?? modelFor(agent, setting);
  return chosen ? { model: chosen, fixed: true } : { model: modelFor(agent, tier), fixed: false };
}
