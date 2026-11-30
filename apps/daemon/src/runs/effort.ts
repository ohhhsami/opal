// What a turn is, and how hard a hatchling thinks about it (plan/05-agent-runtime.md, plan/26-several-at-once.md).
// Talk (small talk, thanks, a question it answers) is not work: it is no request, and gets the least thinking the agent
// offers, as does a small change. A build or research ("medium" here) gets the agent's full thinking, with no cap.
// One judge question decides both, in parallel with where the words go; without it, or when it is unsure or slow,
// the words do (the owner, 2026-11-30: small talk was taken as a task, and answered as slowly as one).
import type { Judge } from "../judges/index.ts";

export type Effort = "low" | "medium";

const SURE = 0.6;
/** How long whether the turn is work waits for the judge. The run starts meanwhile; only its request waits. */
const ASKS_MS = 4000;
const BUILD = /\b(build|make|create|set ?up|design|redesign|plan|research|compare|find|track|tracker|module|page|website|site|dashboard|collection|import|organi[sz]e|routine|workflow|report|analy[sz]e)\b/i;
/** Words that ask for something to be done or changed, beyond a build. */
const ACT = /\b(add|change|remove|delete|fix|update|move|rename|write|draft|send|remind|schedule|book|edit|put|save|log|record|undo|redo|carry on|keep going|go ahead|do it|start|stop|continue|finish|try)\b/i;
/** Words that open small talk. "yes", "ok" and "no" are left out: they often approve or refuse an offer. */
const TALK = /^\W*(hi|hey|hello|hiya|yo|good (morning|afternoon|evening|night)|morning|evening|thanks?|thank you|thx|ty|cheers|cool|nice|great|awesome|amazing|lovely|lol|haha+|wow|how are you|how('| i)s it going|how are things|what'?s up|sup|bye|good ?bye|see you|night|i'?m (good|fine|tired|back|bored|happy|sad)|love (it|you|that))\b/i;
/** Words at most this many, with no sign of a build, are a quick turn. */
const QUICK_WORDS = 14;

const count = (text: string) => text.trim().split(/\s+/).filter(Boolean).length;

export function effortByWords(text: string): Effort {
  return count(text) <= QUICK_WORDS && !BUILD.test(text) ? "low" : "medium";
}

/** Whether the words alone ask for work: anything but plain small talk. A question stays a request, closed by its answer. */
export function asksByWords(text: string): boolean {
  return BUILD.test(text) || ACT.test(text) || !TALK.test(text);
}

/** How a turn is read: `effort` is read once when the run is ready, `asks` resolves to whether it is work for the owner. */
export type TurnRead = { effort: () => Effort; asks: Promise<boolean> };

/** Reads a turn. A judge still working when the run is ready costs the user no time. */
export function readTurn(judge: Judge, text: string, said = ""): TurnRead {
  let effort = effortByWords(text);
  const words = asksByWords(text);
  const judged = judge(`${said ? `The hatchling last said:\n${said}\n\n` : ""}The user now says:\n${text}`, [{
    type: "choice", name: "turn", instructions: "What is this turn, and how much thinking does the hatchling need for it?",
    choices: [
      { value: "talk", description: "Talk: small talk, a greeting, thanks, how they or the hatchling are, an opinion, a feeling, a joke, or a question it answers from what it knows or sees. Nothing is to be made, changed or found." },
      { value: "quick", description: "A small piece of work: one change to one thing, an answer to what the hatchling asked, a yes to something small, or one thing to look up." },
      { value: "build", description: "Work: building or redesigning pages, collections or modules (approving a plan the hatchling offered to build counts), research, a plan, or several steps." },
    ],
  }]).then((answers) => {
    const a = answers?.find((x) => x.type === "choice" && x.name === "turn");
    if (a?.type !== "choice" || a.confidence < SURE || !["talk", "quick", "build"].includes(a.choice)) return null;
    effort = a.choice === "build" ? "medium" : "low";
    return a.choice !== "talk";
  }).catch(() => null);
  const asks = Promise.race([judged, new Promise<null>((r) => setTimeout(() => r(null), ASKS_MS).unref())]).then((yes) => yes ?? words);
  return { effort: () => effort, asks };
}
