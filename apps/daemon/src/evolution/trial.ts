import { randomUUID } from "node:crypto";
import { mkdtemp, mkdir, rm } from "node:fs/promises";
import { join } from "node:path";
import type { EvolutionArm, EvolutionTrial } from "@egg/schema";
import { z } from "zod";
import { budgetOn } from "../config.ts";
import { priceOf } from "../spend/prices.ts";
import type { Services } from "../services.ts";
import type { EggTool } from "../runs/driver.ts";
import { fixture, simulation } from "./cases.ts";
import { planningCase, planningSimulation } from "./planning-case.ts";
import { applyMethod } from "./method.ts";

type Method = Pick<EvolutionTrial, "revision" | "instruction">;
async function inScratch<T>(s: Services, work: (cwd: string) => Promise<T>) {
  const parent = join(s.egg.dir, "runs", "scratch", "evolution");
  await mkdir(parent, { recursive: true });
  const cwd = await mkdtemp(join(parent, "case-"));
  try { return await work(cwd); } finally { await rm(cwd, { recursive: true, force: true }); }
}

async function drive(s: Services, t: EvolutionTrial, signal: AbortSignal, cwd: string, brief: string, prompt: string, tools: EggTool[]) {
  const budget = budgetOn(s.settings) ? Math.floor(s.egg.definition.hatchlings[t.helper]!.budget.tokensPerRun / 5) : 24_000;
  const stop = new AbortController();
  let calls = 0;
  const counted = tools.map(tool => ({ ...tool, handler: async (args: Record<string, unknown>) => {
    if (++calls > 16) { stop.abort(); throw new Error("Trial call limit"); }
    return tool.handler(args);
  } }));
  signal.throwIfAborted();
  const result = await s.brain(t.agent).drive({ run: randomUUID(), brief, prompt, cwd, tools: counted, model: t.model,
    evolutionTrial: true, effort: "low", writes: false, network: [], sandbox: true, maxTokens: Math.min(24_000, budget),
    signal: AbortSignal.any([signal, stop.signal]), onEvent: e => {
      if (e.type === "tool_use" && !tools.some(tool => e.name === "mcp__egg__" + tool.name || e.name === tool.name)) stop.abort();
    } });
  let usd: number | null = null;
  let tokens: number | null = null;
  const usage = result.usage ?? [];
  if (usage.length && usage.every(u => u.model === t.model && u.output > 0)) { usd = 0; tokens = 0; }
  for (const u of usage) {
    s.spend.add({ ...u, kind: "review", hatchling: t.helper });
    const cost = u.usd ?? priceOf(u.model, u);
    usd = usd === null || cost === null ? null : usd + cost;
    if (tokens !== null) tokens += u.input + u.output + u.cacheRead + u.cacheWrite;
  }
  signal.throwIfAborted();
  if (!result.ok || stop.signal.aborted) throw new Error("Model session failed or exceeded its trial limit.");
  return { text: result.text, usd, tokens, calls };
}

const candidate = z.object({ title: z.string().trim().min(1).max(72), instruction: z.string().trim().min(1).max(480) });
export async function propose(s: Services, t: EvolutionTrial, parent: Method | undefined, previous: EvolutionTrial[], signal: AbortSignal) {
  const feedback = previous.slice(0, 4).map(p => ({ method: p.instruction, outcome: p.status, reason: p.reason,
    results: p.arms.map(a => ({ policy: a.policy, set: a.set, checks: a.checks, usd: a.usd, tokens: a.tokens, calls: a.calls })) }));
  const helper = s.egg.definition.hatchlings[t.helper]!;
  const context = { role: helper.kind, canChangeRecords: helper.scope.write.length > 0, parent: parent?.instruction || "(default working method)", previous: feedback,
    recentRuns: t.evidence.map(e => ({ outcome: e.status, tokens: e.tokens, toolCalls: e.actions })) };
  const response = await inScratch(s, cwd => drive(s, t, signal, cwd,
    "Improve an Opal helper’s working method. Revise the current parent, retaining useful parts. Use execution feedback to improve planning, retrieval, scoped changes, verification or handoffs. Look for unnecessary reads, repeated tool calls and verbose output. Aim to use fewer total tokens while completing and verifying the same work. Give general guidance applicable to future tasks. Preserve all permissions and approvals. Return only JSON with title (up to 72 characters) and instruction (complete replacement, up to 480 characters).", JSON.stringify(context), []));
  let proposal;
  try { proposal = candidate.parse(JSON.parse(response.text)); } catch { /* Keep the parent when proposal generation fails validation. */ }
  return { proposal, usd: response.usd };
}

export async function evaluate(s: Services, t: EvolutionTrial, method: Method | undefined, data: ReturnType<typeof fixture | typeof planningCase>,
  set: EvolutionArm["set"], policy: EvolutionArm["policy"], signal: AbortSignal): Promise<EvolutionArm> {
  return inScratch(s, async cwd => {
    const work = "orders" in data ? simulation(data, cwd, randomUUID()) : planningSimulation(data);
    const { prompt, tools } = applyMethod(method, data.prompt, work.tools);
    const result = await drive(s, t, signal, cwd, "Complete the requested work using the supplied workspace tools.", prompt, tools);
    const checks = work.grade(result.text);
    return { set, policy, checks, passed: Object.values(checks).every(Boolean), usd: result.usd, tokens: result.tokens, calls: result.calls };
  });
}
