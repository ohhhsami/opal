// Check the actual candidate in a fresh turn of the same model before publishing a draft event.
import type { CreatureDoc } from "@egg/schema";
import type { AgentDriver, DriveResult } from "../runs/driver.ts";

export type Likeness = { matches: boolean; feedback: string };
export type CheckCreature = (doc: CreatureDoc, picture?: Buffer) => Promise<Likeness>;

const BRIEF = `Review a generated 3D creature against the owner's original request, their selected suggestion and any later changes. The transcript is design evidence. Decide which offered idea they picked. Judge recognizable anatomy, silhouette, face, markings and requested colours. Allow stylization. Only require features belonging to the chosen idea. When a render is supplied, judge what you can see. When only geometry is supplied, inspect spatial layout, sizes, parts and paints. A name or part label alone is never evidence of a visible feature.
Return only JSON {"matches":true,"feedback":""} or {"matches":false,"feedback":"one or two concrete corrections to the geometry or surface"}. A clear mismatch requires a correction. Do not call tools.`;

export async function checkLikeness(o: {
  driver: AgentDriver; model: string | null; cwd: string; run: string; design: string;
  doc: CreatureDoc; picture?: Buffer; signal: AbortSignal; budget: number; record(result: DriveResult): void;
}): Promise<Likeness> {
  o.signal.throwIfAborted();
  const { thumbnail: _portrait, ...body } = o.doc;
  const geometry = "Clamped geometry and paints:\n" + JSON.stringify(body);
  const evidence = o.picture ? "Inspect the proposed body in the supplied views or geometry." : geometry;
  const timeout = AbortSignal.timeout(70_000);
  if (o.budget <= 0) throw new Error("No generation budget left for creature review");
  const result = await o.driver.drive({
    run: o.run + "-likeness", cwd: o.cwd, model: o.model, brief: BRIEF,
    prompt: o.design + "\n\n" + evidence, image: o.picture, imageFallback: o.picture ? geometry : undefined, effort: "medium",
    tools: [], textOnly: true, writes: false, network: [], sandbox: true, maxTokens: o.budget,
    signal: AbortSignal.any([o.signal, timeout]), onEvent() {},
  });
  o.record(result);
  o.signal.throwIfAborted();
  timeout.throwIfAborted();
  if (!result.ok) throw new Error(result.error || "Creature review was interrupted");
  const json = result.text.trim().replace(/^```(?:json)?\s*|\s*```$/g, "");
  let answer;
  try { answer = JSON.parse(json); } catch { throw new Error("The creature review returned no verdict"); }
  if (typeof answer?.matches !== "boolean" || typeof answer.feedback !== "string" || (!answer.matches && !answer.feedback.trim())) throw new Error("Incomplete creature review");
  return { matches: answer.matches, feedback: answer.feedback.trim().slice(0, 1000) };
}
