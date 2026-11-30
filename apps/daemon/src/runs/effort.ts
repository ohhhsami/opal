// How hard a hatchling thinks about a turn (plan/05-agent-runtime.md). Deep thinking makes a reply slow, and most turns
// do not need it: an answer, a reply to its question or a small change gets the least the agent offers; a build or
// research a middle amount. Never the owner's highest. The judge decides, in parallel with where the words go; without
// it, or when it is unsure or slow, the words do.
import type { Judge } from "../judges/index.ts";

export type Effort = "low" | "medium";

const SURE = 0.6;
const BUILD = /\b(build|make|create|set ?up|design|redesign|plan|research|compare|find|track|tracker|module|page|website|site|dashboard|collection|import|organi[sz]e|routine|workflow|report|analy[sz]e)\b/i;
/** Words at most this many, with no sign of a build, are a quick turn. */
const QUICK_WORDS = 14;

export function effortByWords(text: string): Effort {
  const words = text.trim().split(/\s+/).filter(Boolean).length;
  return words <= QUICK_WORDS && !BUILD.test(text) ? "low" : "medium";
}

/** Read once when the run is ready. A judge still working then costs the user no time. */
export function turnEffort(judge: Judge, text: string, said = ""): () => Effort {
  let effort = effortByWords(text);
  void judge(`${said ? `The hatchling last said:\n${said.slice(0, 400)}\n\n` : ""}The user now says:\n${text.slice(0, 600)}`, [{
    type: "choice", name: "effort", instructions: "How much thinking does the hatchling need for this turn?",
    choices: [
      { value: "low", description: "Little: a quick answer, small talk, a question about what exists, a fact the hatchling asked for, or a small change to one thing." },
      { value: "medium", description: "More: building or redesigning pages, collections or modules (approving a plan the hatchling offered to build counts), research, a plan, or several steps." },
    ],
  }]).then((answers) => {
    const a = answers?.find((x) => x.type === "choice" && x.name === "effort");
    if (a?.type === "choice" && a.confidence >= SURE && (a.choice === "low" || a.choice === "medium")) effort = a.choice;
  }).catch(() => { /* the words already supplied the fallback */ });
  return () => effort;
}
