// Which model a run thinks with, and a memory moving between models (plan/05-agent-runtime.md, "Model choice").
import { describe, expect, it } from "vitest";
import type { AgentDriver, DriveOptions, DriveResult } from "../src/runs/driver.ts";
import { Services } from "../src/services.ts";
import { newEgg } from "./fixture.ts";

const settings = { egg: "Test", agent: "claude" as const, ears: "local" as const, speaks: false, speakVoice: "", models: { voice: "", drawer: "", thinker: null, helper: null, judge: "", hear: "", speak: "" }, sandbox: false };
const tidier = { id: "h_tidy", name: "Pip", job: "Keep orders tidy", kind: "tidier", runs: "local", schedule: "manual", scope: { read: [], write: [], definition: false, internet: false }, approval: { auto: [], ask: [] }, budget: { tokensPerRun: 30000, runsPerDay: 20 }, createdBy: "h_first", why: "x" };
const until = async (test: () => boolean) => { for (let i = 0; i < 2500 && !test(); i++) await new Promise((r) => setTimeout(r, 8)); expect(test()).toBe(true); };

/** Claude, as far as models go: it remembers which model each drive asked for. */
class Recording implements AgentDriver {
  /** Limits to meet, in turn: the next drive answers with the first. */
  limits: { scope: string; until: string }[] = [];
  constructor(readonly name = "claude") {}
  drives: { model: string | null; resume: string | null; prompt: string; effort?: string; tools: number }[] = [];
  async available() { return { ok: true, detail: "" }; }
  async drive(o: DriveOptions): Promise<DriveResult> {
    this.drives.push({ model: o.model ?? null, resume: o.resume ?? null, prompt: o.prompt, effort: o.effort, tools: o.tools.length });
    const limit = this.limits.shift();
    if (limit) return { ok: false, text: "", tokens: 0, session: null, error: "You've hit your limit", limit };
    const summary = o.prompt.startsWith("Your memory is moving");
    return { ok: true, text: summary ? `Notes ${this.drives.length}.` : "Done.", tokens: 10, session: summary ? o.resume : `s${this.drives.length}` };
  }
}

const open = async () => {
  const egg = await newEgg();
  (egg.definition.hatchlings as Record<string, unknown>).h_tidy = tidier;
  const driver = new Recording();
  return { driver, s: new Services(egg, { driver, settings, keys: {} }) };
};
const ask = (s: Services, effort: "low" | "medium" | "high" | "max") => s.runs.start({ hatchling: "h_tidy", request: `Work at ${effort}`, origin: "schedule", effort });
const answer = async (s: Services, words: string) => {
  await until(() => s.runs.running("h_tidy").some((r) => r.status === "waiting"));
  s.stage.answerRun(s.runs.running("h_tidy")[0]!.id, words);
};

describe("the model a run thinks with", () => {
  it("lets Opal choose a model from the turn", async () => {
    const { driver, s } = await open();
    try {
      await s.runs.start({ hatchling: "h_first", request: "Hi", origin: "chat", effort: "low" });
      expect(driver.drives[0]).toMatchObject({ model: "claude-haiku-5-5", effort: "low" });
    } finally { await s.stop(); }
  });

  it("honours a fixed Opal model while effort follows the task", async () => {
    const { driver, s } = await open();
    s.settings = { ...s.settings, models: { ...s.settings.models, thinker: "high" } };
    try {
      await s.runs.start({ hatchling: "h_first", request: "Hi", origin: "chat", effort: "low" });
      expect(driver.drives[0]).toMatchObject({ model: "claude-opus-5-5", effort: "low" });
    } finally { await s.stop(); }
  });

  it("uses the classifier for handed work rather than only the words", async () => {
    const { driver, s } = await open();
    s.judge = async () => [{ type: "choice", name: "turn", choice: "some", confidence: 0.9 }];
    try {
      await s.runs.start({ hatchling: "h_first", request: "Build it", origin: "schedule" });
      expect(driver.drives[0]).toMatchObject({ model: "claude-sonnet-5-5", effort: "medium" });
    } finally { await s.stop(); }
  });

  it("moves memory up and down with the task, preserving a summary", async () => {
    const { driver, s } = await open();
    try {
      await ask(s, "low");
      await ask(s, "high");
      await ask(s, "low");
      expect(driver.drives.map((d) => [d.model, d.resume])).toEqual([
        ["claude-haiku-5-5", null],
        // Summarised where it was made, then a new session on the next model with the summary.
        ["claude-haiku-5-5", "s1"], ["claude-opus-5-5", null],
        ["claude-opus-5-5", "s3"], ["claude-haiku-5-5", null],
      ]);
      expect(driver.drives[1]).toMatchObject({ tools: 0, effort: "low" });
      expect(driver.drives[2]!.prompt).toContain("Notes 2.");
    } finally { await s.stop(); }
  });

  it("moves automatically, and asks before Fable", async () => {
    const { driver, s } = await open();
    try {
      await ask(s, "low");
      await ask(s, "medium");
      await ask(s, "high");
      expect(driver.drives.at(-1)).toMatchObject({ model: "claude-opus-5-5", resume: null });
      const fable = ask(s, "max");
      await answer(s, "Fable 5.2");
      await fable;
      expect(driver.drives.slice(-2).map((d) => [d.model, d.resume])).toEqual([["claude-opus-5-5", "s5"], ["claude-fable-5-2", null]]);
      const no = s.runs.start({ hatchling: "h_tidy", request: "Another app", origin: "schedule", memory: "fresh", effort: "max" });
      await answer(s, "Opus 5.5");
      await no;
      expect(driver.drives.at(-1)).toMatchObject({ model: "claude-opus-5-5", resume: null });
    } finally { await s.stop(); }
  });
});

describe("a model at its limit", () => {
  const later = () => new Date(Date.now() + 3_600_000).toISOString();

  it("is not asked about, and the work goes to the next best", async () => {
    const { driver, s } = await open();
    try {
      s.limits.met({ scope: "fable", until: later() });
      await ask(s, "max");
      expect(driver.drives.map((d) => d.model)).toEqual(["claude-opus-5-5"]);
    } finally { await s.stop(); }
  });

  it("hands the work on mid-run: a line's limit to the same vendor, a vendor's to the other brain", async () => {
    const { driver, s } = await open();
    const codex = new Recording("codex");
    (s as unknown as { brain: (a: string) => AgentDriver }).brain = (a) => (a === "codex" ? codex : driver);
    try {
      driver.limits.push({ scope: "opus", until: later() });
      await s.runs.start({ hatchling: "h_first", request: "Plan the week", origin: "chat", effort: "high" });
      expect(driver.drives.map((d) => d.model)).toEqual(["claude-opus-5-5", "claude-sonnet-5-5"]);
      expect(driver.drives[1]!.prompt).toContain("usage limit");
      driver.limits.push({ scope: "claude", until: later() });
      await s.runs.start({ hatchling: "h_first", request: "And next week", origin: "chat", effort: "high" });
      expect(codex.drives.map((d) => [d.model, d.resume])).toEqual([["gpt-6.2-sol", null]]);
      expect(s.limits.until("claude-haiku-5-5")).not.toBeNull();
    } finally { await s.stop(); }
  });

  it("brings a memory made on the other brain back, and never asks Claude for a Codex model", async () => {
    const { driver, s } = await open();
    const codex = new Recording("codex");
    (s as unknown as { brain: (a: string) => AgentDriver }).brain = (a) => (a === "codex" ? codex : driver);
    try {
      s.limits.met({ scope: "claude", until: later() });
      await ask(s, "high");
      expect(codex.drives.map((d) => [d.model, d.resume])).toEqual([["gpt-6.2-sol", null]]);
      // Still held: the memory stays where it is, on Codex.
      await ask(s, "high");
      expect(codex.drives.map((d) => [d.model, d.resume])).toEqual([["gpt-6.2-sol", null], ["gpt-6.2-sol", "s1"]]);
      expect(driver.drives).toEqual([]);
      // Lifted: summarised on Codex, where it was made, then a new session on Claude.
      s.limits.met({ scope: "claude", until: new Date(Date.now() - 1000).toISOString() });
      await ask(s, "high");
      expect(codex.drives.at(-1)).toMatchObject({ model: "gpt-6.2-sol", resume: "s2", tools: 0 });
      expect(driver.drives.map((d) => [d.model, d.resume])).toEqual([["claude-opus-5-5", null]]);
    } finally { await s.stop(); }
  });

  it("stays with its own vendor when the owner says so", async () => {
    const { driver, s } = await open();
    s.settings.otherBrain = false;
    try {
      driver.limits.push({ scope: "claude", until: later() });
      await s.runs.start({ hatchling: "h_first", request: "Plan", origin: "chat", effort: "high" });
      expect(driver.drives).toHaveLength(1);
      expect(s.stage.snapshot().bubbles.map((b) => b.text).join(" ")).toContain("Opus 5.5's usage limit is reached");
    } finally { await s.stop(); }
  });
});
