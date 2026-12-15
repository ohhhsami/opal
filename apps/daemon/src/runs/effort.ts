// What a turn is, and how hard an assistant thinks about it (plan/05-agent-runtime.md, plan/26-several-at-once.md).
// Talk (small talk, thanks, a question it answers) is not work: it is no request, and gets the least thinking the agent
// offers, as does a clear instruction. Some thinking is medium, real thinking (a build, research, a plan) high, and a
// whole complex application or website max. The tier also picks a helper's model (runs/models.ts).
// One judge question decides both, in parallel with where the words go; without it, or when it is unsure or slow,
// the words do (the owner, 2026-11-30: small talk was taken as a task, and answered as slowly as one).
import type { Judge } from "../judges/index.ts";
import type { Tier } from "./models.ts";

export type Effort = Tier;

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
  return BUILD.test(text) ? "high" : count(text) <= QUICK_WORDS ? "low" : "medium";
}

const CHOICES = [
  { value: "talk", description: "Talk: small talk, a greeting, thanks, how they or the assistant are, an opinion, a feeling, a joke, or a question it answers from what it knows or sees. Nothing is to be made, changed or found." },
  { value: "clear", description: "A clear instruction that needs no thinking: one change to one thing, an answer to what the assistant asked, a yes to something small, or one thing to look up." },
  { value: "some", description: "Some thinking: a few changes, a small page or view, a short comparison, or a question that needs a little looking into." },
  { value: "think", description: "Real thinking: building or redesigning pages, collections or modules (approving a plan the assistant offered to build counts), research, a plan, or several steps." },
  { value: "complex", description: "A whole complex application, website or game built from scratch, with many parts." },
] as const;
const TIER: Record<string, Effort> = { talk: "low", clear: "low", some: "medium", think: "high", complex: "max" };

/** One judge question: what the turn is. Null when the judge is off, failed or unsure. */
async function judged(judge: Judge, text: string, said: string): Promise<{ tier: Effort; asks: boolean } | null> {
  const answers = await judge(`${said ? `The assistant last said:\n${said}\n\n` : ""}The user now says:\n${text}`, [{
    type: "choice", name: "turn", instructions: "What is this turn, and how much thinking does the assistant need for it?", choices: [...CHOICES],
  }]).catch(() => null);
  const a = answers?.find((x) => x.type === "choice" && x.name === "turn");
  if (a?.type !== "choice" || a.confidence < SURE || !(a.choice in TIER)) return null;
  return { tier: TIER[a.choice]!, asks: a.choice !== "talk" };
}

/** How much thinking work handed to an assistant needs: the judge when it answers in time and is sure, else the words. */
export async function tierOfWork(judge: Judge, text: string): Promise<Effort> {
  const read = await Promise.race([judged(judge, text, ""), new Promise<null>((r) => setTimeout(() => r(null), ASKS_MS).unref())]);
  return read?.tier ?? effortByWords(text);
}

/** Whether the words alone ask for work: anything but plain small talk. A question stays a request, closed by its answer. */
export function asksByWords(text: string): boolean {
  return BUILD.test(text) || ACT.test(text) || !TALK.test(text);
}

/** How a turn is read: `effort` is read once when the run is ready, `asks` resolves to whether it is work for the owner. */
export type TurnRead = { effort: () => Effort | Promise<Effort>; asks: Promise<boolean> };

/** Starts classification during setup; selection waits for its bounded result before choosing a model. */
export function readTurn(judge: Judge, text: string, said = ""): TurnRead {
  let effort = effortByWords(text);
  const words = asksByWords(text);
  const read = judged(judge, text, said).then((r) => { if (r) effort = r.tier; return r ? r.asks : null; });
  let timer: ReturnType<typeof setTimeout>;
  const ready = Promise.race([read, new Promise<null>((r) => { timer = setTimeout(() => r(null), ASKS_MS); timer.unref(); })]).finally(() => clearTimeout(timer));
  const asks = ready.then((yes) => yes ?? words);
  return { effort: () => ready.then(() => effort), asks };
}
