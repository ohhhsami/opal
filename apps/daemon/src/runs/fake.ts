// A scripted driver for tests and for running Egg with no agent connected. It does what a script says:
// write files in its folder, call Egg tools, say something. Each call to `drive` takes the next script step.
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import type { AgentDriver, DriveOptions, DriveResult } from "./driver.ts";

export type FakeStep = { files?: Record<string, string | object>; calls?: { tool: string; args: Record<string, unknown> }[]; say?: string; tokens?: number; model?: string; cacheRead?: number; usd?: number;
  /** Report usage as the session's running total, the way Claude does. */
  sessionTotals?: boolean };

export class FakeDriver implements AgentDriver {
  readonly name = "fake";
  prompts: string[] = [];
  private steps: FakeStep[];
  constructor(steps: FakeStep[] = []) { this.steps = [...steps]; }

  script(...steps: FakeStep[]): void { this.steps.push(...steps); }
  /** What it answers the growth review's look with (growth/look.ts), and what each look asked. Nothing scripted, it says nothing and costs nothing: a look never takes a step meant for a run. */
  ideas: string[] = [];
  looks: string[] = [];
  async available() { return { ok: true, detail: "scripted" }; }

  async drive(o: DriveOptions): Promise<DriveResult> {
    if (o.run === "growth") { this.looks.push(o.prompt); const text = this.ideas.shift(); return { ok: !!text, text: text ?? "", tokens: 0, session: null }; }
    this.prompts.push(o.prompt);
    const step = this.steps.shift() ?? { say: "Nothing to do." };
    for (const [path, content] of Object.entries(step.files ?? {})) {
      const full = join(o.cwd, path);
      mkdirSync(dirname(full), { recursive: true });
      writeFileSync(full, typeof content === "string" ? content : JSON.stringify(content, null, 2) + "\n");
      o.onEvent({ type: "tool_use", id: path, name: "Write", input: { file_path: path }, label: `writing ${path}` });
    }
    for (const call of step.calls ?? []) {
      const t = o.tools.find((x) => x.name === call.tool);
      if (!t) throw new Error(`no tool ${call.tool}`);
      o.onEvent({ type: "tool_use", id: call.tool, name: `mcp__egg__${call.tool}`, input: call.args, label: t.label(call.args) });
      let ok = true;
      try { await t.handler(call.args); } catch { ok = false; }
      o.onEvent({ type: "tool_result", id: call.tool, ok });
    }
    const text = step.say ?? "Done.";
    o.onEvent({ type: "text_delta", text });
    const tokens = step.tokens ?? 100;
    return { ok: tokens <= o.maxTokens, text, tokens, session: "fake", overBudget: tokens > o.maxTokens, sessionTotals: step.sessionTotals, usage: [{ model: step.model ?? "fake", input: tokens, output: 0, cacheRead: step.cacheRead ?? 0, cacheWrite: 0, usd: step.usd, billed: "plan" }] };
  }
}
