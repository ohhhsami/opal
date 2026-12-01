// A run's own log, read back: the steps it took and the words it wrote, as the owner watches one piece of work.
import type { RunEvent } from "@egg/schema";
import { readFileSync } from "node:fs";

export type RunLog = { steps: string[]; text: string; thinking: boolean };

/** The steps and words in a run's events file, the last of each. Nothing when there is no file yet. */
export function runLog(file: string): RunLog {
  let raw = "";
  try { raw = readFileSync(file, "utf8"); } catch { return { steps: [], text: "", thinking: false }; }
  const steps: string[] = [];
  let text = "";
  let thinking = false;
  for (const line of raw.split("\n")) {
    if (!line) continue;
    let e: RunEvent;
    try { e = JSON.parse(line) as RunEvent; } catch { continue; }
    if (e.type === "tool_use") { if (steps.at(-1) !== e.label) steps.push(e.label); thinking = false; }
    else if (e.type === "text_delta") { text += e.text; thinking = false; }
    else if (e.type === "thinking_delta" || e.type === "tool_result") thinking = true;
  }
  return { steps, text, thinking };
}
