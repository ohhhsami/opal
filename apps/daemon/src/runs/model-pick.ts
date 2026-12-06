// This run's model, and moving a memory from one model to another (plan/05-agent-runtime.md, "Model choice").
// A memory remembers the model it was made on. Moving it summarises it there and starts a new session on the next
// model with the summary (the owner, 2026-12-04). The first move of a memory is free; a later move up is asked,
// since each summary costs. Work never moves down by itself: it stays where it is. Fable or Astra is always asked.
import type { Hatchling } from "@egg/schema";
import type { Services } from "../services.ts";
import type { DriveResult } from "./driver.ts";
import { chiefModel, familyOf, helperModel, LADDER, modelFor, modelLabel, type Tier, TIERS, tierOf, vendorOf, VENDORS } from "./models.ts";
import { tierOfWork } from "./effort.ts";

/** How long a question about the model waits. Unanswered, the run goes on the safer way: Opus, or where it was. */
const ASK_MS = 5 * 60_000;

/** `agent` is the brain that runs it: the one in Settings, or another vendor's when a limit sent the work there. */
export type Pick = { model: string | null; tier: Tier; from: string | null; agent: string };

const rank = (m: string | null | undefined) => { const t = tierOf(m); return t ? TIERS.indexOf(t) : -1; };

async function yes(s: Services, run: string, by: string, question: string, go: string, stay: string): Promise<boolean> {
  s.runs.setStatus(run, "waiting");
  const answer = await s.stage.ask(question, [go, stay], by, ASK_MS, run);
  s.runs.setStatus(run, "running");
  return answer === go;
}

/**
 * Picks the model for this run. `tier` is the work's, when the turn was read; otherwise it is read now for a helper.
 * `from` is set when the memory moves: the model it was on, to be summarised there first.
 */
export async function pickModel(s: Services, h: Hatchling, run: string, request: string, tier: Tier | undefined, memory: string, session: string | null, owner = false): Promise<Pick> {
  const was = session ? s.egg.db.meta(`model:${memory}`) ?? null : null;
  const wanted = await want(s, h, run, request, tier, memory, session, was, owner);
  const pick = await standIn(s, wanted);
  return { ...pick, from: session && was && pick.model && was !== pick.model ? was : null };
}

async function want(s: Services, h: Hatchling, run: string, request: string, tier: Tier | undefined, memory: string, session: string | null, was: string | null, owner: boolean): Promise<Pick> {
  const agent = s.driver.name;
  // A model runs on its own vendor's brain: Claude is never asked for one of Codex's.
  const move = (model: string | null, t: Tier): Pick => ({ model, tier: t, from: null, agent: agentOf(s, model) });
  if (h.kind === "first") return move(chiefModel(agent, h.model, s.settings.models.thinker), tier ?? "high");
  const fixed = helperModel(agent, h.model, s.settings.models.helper, "high");
  // A model the owner chose moves the memory without asking.
  if (fixed.fixed) return move(fixed.model, tier ?? "high");
  let t = tier ?? await tierOfWork(s.judge, request);
  let model = modelFor(agent, t);
  if (!model) return move(null, t);
  // Max held by a limit is not asked about: the work goes to the next best.
  if (t === "max" && s.limits.until(model)) { t = "high"; model = modelFor(agent, "high")!; }
  if (t === "max") {
    const high = modelFor(agent, "high")!;
    if (!await yes(s, run, h.id, `${modelLabel(model)} for this?`, modelLabel(model), modelLabel(high))) { t = "high"; model = high; }
    else return move(model, t);
  }
  if (!session || !was || was === model) return move(model, t);
  // A memory made on another brain (Settings changed since, or a limit sent it there) comes to this one, unasked.
  if (vendorOf(was) !== vendorOf(model)) return move(model, t);
  // Down: the work stays on the stronger model, with no summary.
  if (rank(model) <= rank(was) && !owner && !s.limits.until(was)) return move(was, t);
  const moves = Number(s.egg.db.meta(`moves:${memory}`) ?? 0);
  if (moves >= 1 && !owner && !s.limits.until(model) && !await yes(s, run, h.id, `Move to ${modelLabel(model)}? Memory gets summarised.`, `Move to ${modelLabel(model)}`, `Stay on ${modelLabel(was)}`)) return move(was, t);
  return move(model, t);
}

/**
 * The brain that runs a model: the vendor's agent. The one in Settings for a model of no known vendor, and always
 * when Settings names an agent with no ladder, which is left alone.
 */
export const agentOf = (s: Services, model: string | null | undefined) => (familyOf(s.driver.name) ? VENDORS.find((v) => v.family === vendorOf(model))?.agent : undefined) ?? s.driver.name;

/**
 * The pick itself when no limit holds it. Otherwise the nearest model that is free: the same vendor a tier down, then
 * up (never to max unless max was wanted), then, when the owner allows another brain (on unless turned off), each
 * other vendor at the same tier, then down, then up. Unchanged when every one is held: the run meets the limit and says so.
 */
export async function standIn(s: Services, pick: Pick): Promise<Pick> {
  if (!pick.model || !s.limits.until(pick.model)) return pick;
  const own = vendorOf(pick.model);
  const at = TIERS.indexOf(pick.tier);
  const near = [at, ...TIERS.map((_, i) => i).filter((i) => i < at).reverse(), ...TIERS.map((_, i) => i).filter((i) => i > at && (TIERS[i] !== "max" || pick.tier === "max"))];
  const vendors = VENDORS.filter((v) => v.family === own || (s.settings.otherBrain !== false && own));
  for (const v of [...vendors.filter((x) => x.family === own), ...vendors.filter((x) => x.family !== own)]) {
    if (v.family !== own && !(await s.brain(v.agent).available().catch(() => ({ ok: false }))).ok) continue;
    for (const i of near) {
      const model = LADDER[v.family][TIERS[i]!];
      if (!s.limits.until(model)) return { ...pick, model, agent: v.agent };
    }
  }
  return pick;
}

const SUMMARY = "Your memory is moving to another model, which starts fresh from what you write now. Write what it needs to carry on: what the user asked, what is done and what is left, decisions and why, open questions, and the exact names, ids and file paths involved. Plain notes. Do not call any tool.";

/** Summarises a memory on the model it was made on. Null when it cannot (signed out, a limit, gone). */
export async function summarise(s: Services, o: { cwd: string; brief: string; session: string; model: string; run: string; signal: AbortSignal }): Promise<{ text: string | null; result: DriveResult }> {
  // A model held by a limit cannot summarise: the conversation so far stands in for it.
  if (s.limits.until(o.model)) return { text: null, result: { ok: false, text: "", tokens: 0 } };
  const r: DriveResult = await s.brain(agentOf(s, o.model)).drive({
    run: o.run, cwd: o.cwd, brief: o.brief, prompt: SUMMARY, tools: [], model: o.model, effort: "low", resume: o.session, signal: o.signal,
    writes: false, network: [], sandbox: s.settings.sandbox, maxTokens: Number.POSITIVE_INFINITY, onEvent: () => undefined,
  }).catch((e: Error) => ({ ok: false, text: "", tokens: 0, error: e.message }));
  // A limit met while summarising is learned, so the next memory to move does not ask in vain.
  if (r.limit) s.limits.met(r.limit);
  return { text: r.ok && r.text.trim() ? r.text.trim() : null, result: r };
}

/** After a turn on `model`: the memory remembers it, and a move is counted. */
export function remember(s: Services, memory: string, model: string | null, moved: boolean): void {
  if (model) s.egg.db.setMeta(`model:${memory}`, model);
  if (moved) s.egg.db.setMeta(`moves:${memory}`, String(Number(s.egg.db.meta(`moves:${memory}`) ?? 0) + 1));
}
