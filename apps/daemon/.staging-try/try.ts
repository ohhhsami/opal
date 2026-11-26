import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { ClaudeDriver } from "../src/runs/claude.ts";
const cwd = join(import.meta.dirname, "cwd"); mkdirSync(cwd, { recursive: true });
const BRIEF = (await import("node:fs")).readFileSync(join(import.meta.dirname, "../src/hatchlings/withdraw.ts"), "utf8").match(/const BRIEF = `([\s\S]*?)`;/)![1]!;
const prompt = ["Waiting:", "- id pr_1, raised 2026-11-26T08:00:00Z: Add a budget page (You asked to see monthly spending)", "- id pr_2, raised 2026-11-26T08:01:00Z: Add a meal log (Track what you eat next to sleep)", "- id ask_3, raised 2026-11-26T08:02:00Z: Remind you to weigh in each morning? (Add a reminder)", "", "Said since:", "[2026-11-26T08:05:00Z] User: actually my bank app already shows monthly spending really well, let's focus on the health side", "[2026-11-26T08:05:20Z] Hatchling: Understood. Health first.", "[2026-11-26T08:06:00Z] User: what would the meal log look like?"].join("\n");
const t = Date.now();
const r = await new ClaudeDriver().drive({ run: "reader", cwd, brief: BRIEF, prompt, tools: [], model: "haiku", resume: null, signal: new AbortController().signal, writes: false, network: [], sandbox: false, maxTokens: 30000, onEvent: () => undefined });
console.log(JSON.stringify({ ok: r.ok, text: r.text, error: r.error, tokens: r.tokens, usage: r.usage, ms: Date.now() - t }, null, 1));
