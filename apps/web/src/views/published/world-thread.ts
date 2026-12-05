import type { WorldProgress } from "@egg/schema/own-world";
// What the world is told of something it asked Egg to make (plan/35-world.md): that it was asked, that the hatchling
// is at work and on what, what it has said since, and that it is done. Each thread of the world's asking is a make
// conversation of its own (`m.<thread>`, daemon makes.ts), apart from the hatchling's threads, and is read from what
// the app already knows of it. Nothing is asked of the daemon and nothing is changed.
import { getState, setState, type State, watchState } from "../../state.ts";

export type ThreadTell = { type: "egg:thread"; thread: string; requestId?: string; progress?: WorldProgress; state: "asked" | "working" | "idle" | "failed"; line?: string | null; said?: { id: string; text: string; at: string }[]; error?: string };
type Known = Pick<State, "talkBubbles" | "work">;

const BUSY = ["queued", "running", "checking", "waiting"];
/** The hatchling takes a moment to start: until it has, or this long has passed, the thread reads as asked. */
const START_MS = 12_000;
const EVERY_MS = 350;
const SAID_MOST = 40;

/** The make conversation a thread of the world's asking is. */
export const talkOf = (thread: string): string => `m.${thread}`;

/** What the hatchling has said in this make conversation since `since`, and whether and on what it works there. */
export function digest(s: Known, talk: string, since: number): { working: boolean; line: string | null; said: { id: string; text: string; at: string }[] } {
  const said = (s.talkBubbles[talk] ?? [])
    .filter((b) => b.who === "hatchling" && !b.mark && b.text.trim() && Date.parse(b.at) >= since)
    .map((b) => ({ id: b.id, text: b.text.slice(0, 2000), at: b.at }));
  const work = Object.values(s.work).flat().find((w) => w.talk === talk && !w.ended && BUSY.includes(w.status));
  return { working: !!work, line: work?.line ?? null, said: said.slice(-SAID_MOST) };
}

/**
 * Follows the make conversation for one thread of the world's asking and says each change. `asked` is called again
 * when the person says more in the same thread. Returns how to stop.
 */
export function follow(thread: string, tell: (m: ThreadTell) => void): { asked(): void; stop(): void } {
  const talk = talkOf(thread);
  // Its words are kept from now on, though the conversation is not open.
  setState((s) => (s.talkBubbles[talk] ? {} : { talkBubbles: { ...s.talkBubbles, [talk]: [] } }));
  const since = Date.now() - 1500;
  let askedAt = Date.now();
  let worked = false;
  let last = "";
  let timer = 0;
  const say = (): void => {
    timer = 0;
    const d = digest(getState(), talk, since);
    if (d.working) worked = true;
    const state = d.working ? "working" : worked || Date.now() - askedAt > START_MS ? "idle" : "asked";
    const m: ThreadTell = { type: "egg:thread", thread, state, line: d.line, said: d.said };
    const key = JSON.stringify({ state, line: d.line, said: d.said.map((x) => [x.id, x.text]) });
    if (key === last) return;
    last = key;
    tell(m);
  };
  // The app's state changes many times a second while a hatchling works: the world is told a few times a second.
  const soon = (): void => { if (!timer) timer = window.setTimeout(say, EVERY_MS); };
  const unwatch = watchState(soon);
  // With nothing changing, the thread still goes from asked to idle when the hatchling never started.
  const tick = window.setInterval(soon, 4000);
  return {
    asked: () => { askedAt = Date.now(); worked = false; soon(); },
    stop: () => { unwatch(); clearInterval(tick); clearTimeout(timer); },
  };
}
