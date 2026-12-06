// A small job names its model for the brain in Settings now, and steps aside for a limit (plan/05-agent-runtime.md, "Model choice").
import { describe, expect, it } from "vitest";
import type { AgentDriver, DriveOptions, DriveResult } from "../src/runs/driver.ts";
import { small } from "../src/runs/small.ts";
import { Services } from "../src/services.ts";
import { newEgg } from "./fixture.ts";

const models = { voice: "", drawer: "", thinker: null, helper: null, judge: "", hear: "", speak: "" };
const settings = (agent: "claude" | "codex") => ({ egg: "Test", agent, ears: "local" as const, speaks: false, speakVoice: "", models: { ...models }, sandbox: false });
const later = () => new Date(Date.now() + 3_600_000).toISOString();

class Recording implements AgentDriver {
  limit: { scope: string; until: string } | null = null;
  models: (string | null)[] = [];
  constructor(readonly name: string) {}
  async available() { return { ok: true, detail: "" }; }
  async drive(o: DriveOptions): Promise<DriveResult> {
    this.models.push(o.model ?? null);
    return this.limit ? { ok: false, text: "", tokens: 0, error: "You've hit your limit", limit: this.limit } : { ok: true, text: "{}", tokens: 5 };
  }
}

const open = async (agent: "claude" | "codex") => {
  const claude = new Recording("claude");
  const codex = new Recording("codex");
  const s = new Services(await newEgg(), { driver: agent === "claude" ? claude : codex, settings: settings(agent), keys: {} });
  (s as unknown as { brain: (a: string) => AgentDriver }).brain = (a) => (a === "codex" ? codex : claude);
  return { s, claude, codex };
};
const job = (s: Services, setting: string | null | undefined, tier: "low" | "high") =>
  small(s, setting, tier, { run: "t", cwd: s.egg.dir, brief: "", prompt: "", tools: [], writes: false, network: [], sandbox: false, maxTokens: 100, signal: new AbortController().signal, onEvent: () => undefined });

describe("a small job", () => {
  it("names the model on either brain, never the agent's own default", async () => {
    const a = await open("codex");
    const b = await open("claude");
    try {
      await job(a.s, undefined, "low");
      await job(a.s, null, "high");
      expect(a.codex.models).toEqual(["gpt-6-luna", "gpt-6.2-sol"]);
      await job(b.s, undefined, "low");
      await job(b.s, "medium", "high");
      expect(b.claude.models).toEqual(["claude-haiku-5-5", "claude-sonnet-5-5"]);
    } finally { await a.s.stop(); await b.s.stop(); }
  });

  it("runs a model of the other vendor on that vendor's brain", async () => {
    const { s, claude, codex } = await open("claude");
    try {
      await job(s, "gpt-6-luna", "low");
      expect(codex.models).toEqual(["gpt-6-luna"]);
      expect(claude.models).toEqual([]);
    } finally { await s.stop(); }
  });

  it("learns a limit it meets, and the next one goes to the other brain", async () => {
    const { s, claude, codex } = await open("codex");
    try {
      codex.limit = { scope: "openai", until: later() };
      expect((await job(s, undefined, "low")).ok).toBe(false);
      expect(s.limits.until("gpt-6-luna")).toBeTruthy();
      expect((await job(s, undefined, "low")).ok).toBe(true);
      expect(codex.models).toEqual(["gpt-6-luna"]);
      expect(claude.models).toEqual(["claude-haiku-5-5"]);
      // Kept to its own brain when the owner says so: it meets the limit again.
      s.settings.otherBrain = false;
      expect((await job(s, undefined, "low")).ok).toBe(false);
      expect(claude.models).toHaveLength(1);
    } finally { await s.stop(); }
  });
});
