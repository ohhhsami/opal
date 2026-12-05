// A turn that arrives while its hatchling is working. The hatchling decides what the words are (plan/26-several-at-once.md):
// more for one piece of work in flight, which takes them in and goes on (steer); more for work finished earlier, which is
// picked up again in its own memory (back); something new, which runs beside;
// something new that must come first (pause); or the end of the first work (stop).
// A judge decides when there is one. Without it, or when it is unsure or slow, a few words of the turn do.
import type { Run } from "@egg/schema";
import { asksByWords } from "./effort.ts";
import type { Judge } from "../judges/index.ts";
import type { WhileBusy } from "./runner.ts";

/** How long the turn waits for the judge before the words decide. */
const JUDGE_MS = 2000;
const SURE = 0.55;

const STOP = /^\W*(stop|cancel|never ?mind|forget (it|that)|scrap (it|that))\b/i;
const CORRECT = /^\W*(no|nope|wait|actually|instead|not that|undo)\b/i;
const FIRST = /\b(first|before (that|you (go on|continue|finish))|hold on|pause|one (sec|second|moment)|real quick|quickly)\b/i;
/** A few words alone are the rest of a thought, not a new request. */
const FRAGMENT_WORDS = 4;
/** Spoken over a reply, words up to this many steer it. A longer turn is a thought of its own, and may be something new. */
const OVER_WORDS = 12;

/** What a turn does: steer names the run it goes to, back the earlier work it picks up again. */
export type Decision = { how: WhileBusy } | { how: "steer"; run: string } | { how: "back"; topic: string };

/**
 * The decision from the words alone. A turn that cancels stops the work, one that asks to go first puts it down.
 * A correction, a few words alone, and a short turn spoken over a reply are more for the work in flight. Anything else
 * runs beside: a long turn about something else must never take the place of the work.
 */
export function byWords(text: string, spokenOver = false): WhileBusy | "steer" {
  if (STOP.test(text)) return "stop";
  if (FIRST.test(text)) return "pause";
  const words = text.trim().split(/\s+/).length;
  if (!CORRECT.test(text) && /[?？]$/.test(text.trim())) return "beside";
  return CORRECT.test(text) || words <= FRAGMENT_WORDS || (spokenOver && words <= OVER_WORDS) ? "steer" : "beside";
}

/** Work done before in this conversation, which new words may come back to. */
export type Past = { id: string; title: string; request: string; said: string };

/**
 * What a new turn does. `work` is every run of the hatchling in flight, its own first. `said` is the last thing it
 * said to the user, which the words may answer. `past` is work it finished here, newest first, which keeps its memory.
 */
export async function whileBusy(judge: Judge, work: (Run & { earlier?: boolean; asking?: { question: string; options: string[] } })[], text: string, spokenOver: boolean, said = "", past: Past[] = []): Promise<Decision> {
  const front = work[0];
  const words = byWords(text, spokenOver);
  const normal = (value: string) => value.trim().toLowerCase().replace(/[.!?]+$/, "");
  const current = work.find(r => !r.earlier);
  const matches = work.filter(r => !r.earlier && r.asking?.options.some(option => normal(option) === normal(text)));
  if (matches.length === 1 && matches[0] === current) return { how: "steer", run: matches[0]!.id };
  let fallback: Decision = { how: "stop" };
  if (front) {
    if (words !== "steer") fallback = { how: words };
    else if (!current || !asksByWords(text) || current.status === "waiting") fallback = { how: "beside" };
    else fallback = { how: "steer", run: current.id };
  }
  const flat = (t: string, _n?: number) => t.replace(/\s+/g, " ");
  const listed = work.map((r, i) => `${i + 1}. ${flat(r.request, 400)}${r.earlier ? " (earlier topic)" : ""}${r.status === "waiting" ? ` (waiting for an answer to: ${r.asking?.question ?? "a question"})` : r.status === "paused" ? " (put down for now)" : ""}`).join("\n");
  const before = past.map((p, i) => `${String.fromCharCode(65 + i)}. ${p.title}: asked "${flat(p.request, 300)}"${p.said ? `, ended saying "${flat(p.said, 300)}"` : ""}`).join("\n");
  const state = [
    front ? `The helper is in the middle of this work:\n${listed}` : "The helper has nothing in flight.",
    before ? `Work it finished earlier in this conversation, each with its own memory:\n${before}` : "",
    said ? `It last said to the user:\n${said}` : "",
    `The user now says:\n${text}`,
  ].filter(Boolean).join("\n\n");
  const asked = judge(state, [{
    type: "choice", name: "busy", instructions: "Answer the current topic. Keep short follow-ups with the current conversation. Answer a question about progress beside the work without redirecting the running job. Only route words to an earlier topic when the user refers back to it, and to a waiting question when they answer it. Spoken words often arrive in pieces: a piece that carries on a thought belongs to the work it carries on. Words about a different subject are new, even when spoken over the helper or right after it: a coffee shop and a gym routine are two pieces of work.",
    choices: [
      ...work.map((r, i) => ({ value: `steer_${i + 1}`, description: `More for work ${i + 1}: they add to it, correct it, change it, answer its question, or carry on the thought that asked for it. It takes them in and goes on.` })),
      ...past.map((p, i) => ({ value: `back_${String.fromCharCode(97 + i)}`, description: `About earlier work ${String.fromCharCode(65 + i)} (${p.title}): they answer it, approve it, change it or ask for more of it. It is picked up again in its own memory.` })),
      front
        ? { value: "beside", description: "Something new, separate from all the work above. It starts now, at the same time." }
        : { value: "new", description: "Anything else: something new, or talk with the helper itself." },
      ...(front ? [
        { value: "pause", description: "Something new that has to come first: urgent or quick, or work 1 depends on it. Work 1 waits until it is done." },
        { value: "stop", description: "The user cancels work 1, or plainly asks for something else instead of it. Words that add to the same wish, or arrive in the middle of a thought, are not this. It ends and the new words take its place." },
      ] : []),
    ],
  }]).catch(() => null);
  const answers = await Promise.race([asked, new Promise<null>((r) => setTimeout(() => r(null), JUDGE_MS).unref())]);
  const a = answers?.find((x) => x.type === "choice" && x.name === "busy");
  if (a?.type !== "choice" || a.confidence < SURE) return fallback;
  const n = /^steer_(\d+)$/.exec(a.choice);
  const target = n ? work[Number(n[1]) - 1] : undefined;
  if (target) return { how: "steer", run: target.id };
  const b = /^back_([a-z])$/.exec(a.choice);
  const earlier = b ? past[b[1]!.charCodeAt(0) - 97] : undefined;
  if (earlier) return { how: "back", topic: earlier.id };
  if (!front) return { how: "stop" };
  return a.choice === "stop" || a.choice === "pause" || a.choice === "beside" ? { how: a.choice } : fallback;
}
