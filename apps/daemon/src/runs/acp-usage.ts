// What an ACP turn used. An agent may answer a prompt with that turn's own count (ACP's `usage`, still marked
// experimental), and Codex also names the model in `_meta.quota`. Without either, the caller falls back to the
// size of the context, which is rough.
import type { SessionConfigOption } from "@agentclientprotocol/sdk";

export type TurnUsage = { input: number; output: number; cacheRead: number; cacheWrite: number };

const n = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? Math.max(0, v) : 0);

/** The turn's own count from a prompt's answer, or null when the agent gave none. Input is new input: cache apart. */
export function turnUsageOf(end: unknown): TurnUsage | null {
  const u = (end as { usage?: Record<string, unknown> | null } | null)?.usage;
  if (!u || typeof u !== "object") return null;
  const t: TurnUsage = { input: n(u.inputTokens), output: n(u.outputTokens), cacheRead: n(u.cachedReadTokens), cacheWrite: n(u.cachedWriteTokens) };
  return t.input || t.output || t.cacheRead || t.cacheWrite ? t : null;
}

/** The model the agent says the turn ran on. */
export function modelOf(end: unknown): string | null {
  const m = (end as { _meta?: { quota?: { model_usage?: { model?: unknown }[] } } | null } | null)?._meta?.quota?.model_usage?.[0]?.model;
  return typeof m === "string" && m ? m : null;
}

/** The model the session is set to, from its config options. */
export function currentModel(offered: SessionConfigOption[]): string | null {
  const c = offered.find((x) => x.category === "model" && x.type === "select") as { currentValue?: unknown } | undefined;
  return typeof c?.currentValue === "string" && c.currentValue ? c.currentValue : null;
}
