// A helper is woken when its computer answers (plan/09-cloud-halves.md). The answer is shown in the conversation,
// and when it leaves something of what the owner asked, the helper that sent the task gets a turn with it, on the
// same request and in the memory it worked in. It does what is left, or says in plain words what stops it.
import type { OwnerRequest } from "@egg/schema";
import { assessRequest } from "../runs/request-outcome.ts";
import type { Services } from "../services.ts";

/** Wakes in a row with no word from the owner between them. After that the helper says so and waits for the owner. */
export const MOST_WAKES = 3;
/** How long a wake waits for the helper's other work to end before it runs beside it. */
const WAIT_MS = 2 * 60_000;
const LONG = 4000;

export type Answered = { hatchling: string; run: string; task: string; talk?: string; thread?: string; localRun?: string; answer?: string; answeredAt?: number };

const requestOf = (s: Services, run: string): OwnerRequest | undefined => { const id = s.runs.requests.ofRun(run); return id ? s.runs.requests.get(id) : undefined; };

/**
 * Whether the computer's answer leaves something of what the owner asked. An answer that did not arrive whole always
 * does. One that did is read against the owner's words, as a helper's own last reply is when its run ends.
 */
export async function leaves(s: Services, e: Answered, answer: string, delivered: boolean, applied: boolean): Promise<boolean> {
  if (!e.localRun) return false;
  const text = requestOf(s, e.localRun)?.text ?? s.runs.get(e.localRun)?.request;
  if (!text) return false;
  if (!delivered) return true;
  const request = { ...requestOf(s, e.localRun), text } as OwnerRequest;
  const save = applied ? { summary: "The computer's result was kept in Opal.", undone: false } : undefined;
  return (await assessRequest(s.judge, request, answer, save as never)).kind !== "done";
}

/**
 * Gives the helper its turn. "wait" while its other work goes on, so it wakes in its own memory. "done" once the run
 * has started, or when there is nothing to wake for: the owner dropped the request, or took it up again themselves.
 */
export function wake(s: Services, e: Answered): "wait" | "done" {
  const h = s.egg.definition.hatchlings[e.hatchling];
  if (!h || !e.localRun || e.answer === undefined) return "done";
  const r = requestOf(s, e.localRun);
  const asked = r?.text ?? s.runs.get(e.localRun)?.request;
  if (!asked || r && r.status !== "open") return "done";
  if (s.runs.running(h.id).length && Date.now() - (e.answeredAt ?? 0) < WAIT_MS) return "wait";
  const where = (r && s.runs.requests.threadOf(r.id)) ?? e.talk ?? e.thread ?? s.stage.thread;
  const talk = s.talks.get(where) ? where : undefined;
  const here = !talk && h.id !== "h_first";
  // A helper and its computer never go round alone: any word from the owner starts the count again.
  const key = `woke:${r?.id ?? e.localRun}`;
  const after = s.egg.db.get<{ row: number | null }>("SELECT MAX(rowid) AS row FROM stage WHERE thread = ? AND kind = 'bubble' AND json_extract(json, '$.who') = 'user'", where)?.row ?? 0;
  const was = JSON.parse(s.egg.db.meta(key) ?? "null") as { n: number; after: number } | null;
  const n = was && was.after === after ? was.n : 0;
  if (n >= MOST_WAKES) {
    const question = `I tried this ${MOST_WAKES} times and it is still not done. Tell me how you want me to go on.`;
    if (r) s.runs.requests.askDirection(r.id, question);
    s.stage.bubble("hatchling", question, { source: "task", hatchling: h.id, talk, thread: where, here });
    return "done";
  }
  s.egg.db.setMeta(key, JSON.stringify({ n: n + 1, after }));
  const clip = (t: string, long: number) => t.length > long ? `${t.slice(0, long)} …` : t;
  const extra = [
    `Your computer has finished the task you gave it ("${clip(e.task.trim(), 300)}") and answered:\n"${clip(e.answer.trim(), LONG)}"`,
    "The user already reads that answer in this conversation, so do not repeat it. This is not a new message from the user: it is your own turn to go on with what they asked.",
    "Compare the answer with what the user asked. If something is left, do the next step now. To have your computer try again, give it a task that says what to do differently and what it needs: the same task again only returns this same answer. When only the user can unblock it, say in one or two plain sentences what you need from them and why, or ask with ask_user.",
    "If your computer could not do it, say what it tried and what stopped it, in plain words. Never say something was done that the answer does not show. If nothing is left, say so in one short sentence.",
  ].join("\n\n");
  void s.runs.start({ hatchling: h.id, request: asked, origin: "chat", source: "task", talk, thread: where, here, busy: "beside", topic: r?.topic ?? undefined, again: r?.id, effort: "high", extra })
    .catch((error: Error) => s.egg.stream.emit({ type: "notice", text: error.message.slice(0, 120) }));
  return "done";
}
