// A turn that arrives while its hatchling is working. Something has to give, and which thing is a decision:
// the work in flight ends, or is put down until the new turn is done, or goes on with the new turn beside it.
// A judge decides when there is one. Without it, or when it is unsure or slow, a few words of the turn do.
import type { Run } from "@egg/schema";
import type { Judge } from "../judges/index.ts";
import type { WhileBusy } from "./runner.ts";

/** How long the turn waits for the judge before the words decide. */
const JUDGE_MS = 2000;

const STOP = /^\W*(no|nope|stop|cancel|wait|never ?mind|forget (it|that)|scrap (it|that)|not that|actually|instead|undo)\b/i;
const FIRST = /\b(first|before (that|you (go on|continue|finish))|hold on|pause|one (sec|second|moment)|real quick|quickly)\b/i;

/** The decision from the words alone: a turn that opens by refusing ends the work, one that asks to go first puts it down, anything else runs beside. */
export function byWords(text: string): WhileBusy {
  return STOP.test(text) ? "stop" : FIRST.test(text) ? "pause" : "beside";
}

/**
 * What a new turn does to the run in flight. `spokenOver` is set when the user talked over a reply they were being
 * given: with nothing else to go on, that is steering, and the reply ends.
 */
export async function whileBusy(judge: Judge, front: Run, text: string, spokenOver: boolean): Promise<WhileBusy> {
  // A run waiting on a question is waiting for these very words.
  if (front.status === "waiting") return "stop";
  const fallback: WhileBusy = spokenOver && byWords(text) === "beside" ? "stop" : byWords(text);
  const asked = judge(`The hatchling is in the middle of this work:\n${front.request.slice(0, 600)}\n\nThe user now says:\n${text.slice(0, 600)}`, [{
    type: "choice", name: "busy", instructions: "What should happen to the work in the middle of being done?",
    choices: [
      { value: "stop", description: "The user is correcting, replacing or cancelling that work, or changed their mind about it. It should end and the new words take its place." },
      { value: "pause", description: "The new request is separate but has to come first: it is urgent or quick and the user wants it now, or the work depends on it. The work is put down and picked up again after." },
      { value: "beside", description: "The new request is separate and neither needs the other. Both go on at the same time." },
    ],
  }]).catch(() => null);
  const answers = await Promise.race([asked, new Promise<null>((r) => setTimeout(() => r(null), JUDGE_MS).unref())]);
  const a = answers?.find((x) => x.type === "choice" && x.name === "busy");
  return a?.type === "choice" && a.confidence >= 0.55 && (a.choice === "stop" || a.choice === "pause" || a.choice === "beside") ? a.choice : fallback;
}
