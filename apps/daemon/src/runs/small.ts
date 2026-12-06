// A small job outside a run: the heartbeat, the greeting, the reader, a look (plan/05-agent-runtime.md, "Model choice").
// Each names its model for the brain that is in Settings now, and steps aside for a limit as a run does.
import type { Services } from "../services.ts";
import type { DriveOptions, DriveResult } from "./driver.ts";
import { agentOf, standIn } from "./model-pick.ts";
import { modelFor, type Tier, tierOf } from "./models.ts";

/**
 * Drives one small job. `setting` is the owner's (a tier or a model id) and `tier` what it falls to, so the model is
 * always named: left to the agent's own default, Codex ran these on Astra and Claude on Fable (found 2026-12-06).
 * A model of the other vendor's goes to that vendor's brain. One held by a limit gives way to the nearest free one,
 * and a limit met here is learned.
 */
export async function small(s: Services, setting: string | null | undefined, tier: Tier, o: Omit<DriveOptions, "model">): Promise<DriveResult> {
  const model = modelFor(s.driver.name, setting) ?? modelFor(s.driver.name, tier);
  const pick = await standIn(s, { model, tier: tierOf(model) ?? tier, from: null, agent: agentOf(s, model) });
  const result = await s.brain(pick.agent).drive({ ...o, model: pick.model });
  if (result.limit) s.limits.met(result.limit);
  return result;
}
