import type { EvolutionTrial } from "@egg/schema";
import type { EggTool } from "../runs/driver.ts";

// Old lookup-only winners remain effective and can parent a general method.
export const LEGACY = "lookup-search-v1";

export function applyMethod(method: Pick<EvolutionTrial, "revision" | "instruction"> | undefined, prompt: string, tools: EggTool[]) {
  if (!method?.instruction) return { prompt, tools };
  if (method.revision === LEGACY) return { prompt, tools: tools.map(t => t.name === "other_work"
    ? { ...t, description: t.description + " " + method.instruction } : t) };
  return { tools, prompt: "Working method for this turn only, within the helper’s task, scope and approvals:\n" + method.instruction + "\n\n" + prompt };
}
