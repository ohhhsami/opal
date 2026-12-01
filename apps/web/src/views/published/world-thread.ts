// What the world is told of something it asked the first hatchling for (plan/35-world.md): that it was asked, that
// the hatchling is at work and on what, what it has said since, and that it is done. Read from what the app already
// knows of the conversation; nothing is asked of the daemon and nothing is changed.
import { getState, type State, watchState } from "../../state.ts";

export type ThreadTell = { type: "egg:thread"; thread: string; state: "asked" | "working" | "idle" | "failed"; line?: string | null; said?: { id: string; text: string; at: string }[]; error?: string };
type Known = Pick<State, "bubbles" | "running" | "activity" | "live">;

const FIRST = "h_first";
const BUSY = ["queued", "running", "checking", "waiting"];
/** The hatchling takes a moment to start: until it has, or this long has passed, the thread reads as asked. */
const START_MS = 12_000;
const EVERY_MS = 350;
const SAID_MOST = 40;

/** What the first hatchling has said to the owner since `since`, the words it is writing now last, and what it is doing. */
export function digest(s: Known, since: number, now: string): { working: boolean; line: string | null; said: { id: string; text: string; at: string }[] } {
  const said = s.bubbles
    .filter((b) => b.who === "hatchling" && (!b.hatchling || b.hatchling === FIRST) && !b.talk && !b.mark && b.text.trim() && Date.parse(b.at) >= since)
    .map((b) => ({ id: b.id, text: b.text.slice(0, 2000), at: b.at }));
  const writing = (s.live[FIRST] ?? "").trim();
  if (writing) said.push({ id: "writing", text: writing.slice(0, 2000), at: now });
  return { working: BUSY.includes(s.running[FIRST] ?? ""), line: s.activity[FIRST] ?? null, said: said.slice(-SAID_MOST) };
}

/**
 * Follows the conversation for one thread of the world's asking and says each change. `asked` is called again when
 * the person says more in the same thread. Returns how to stop.
 */
export function follow(thread: string, tell: (m: ThreadTell) => void): { asked(): void; stop(): void } {
  const since = Date.now() - 1500;
  let askedAt = Date.now();
  let worked = false;
  let last = "";
  let timer = 0;
  const say = (): void => {
    timer = 0;
    const d = digest(getState(), since, new Date().toISOString());
    if (d.working) worked = true;
    const state = d.working ? "working" : worked || Date.now() - askedAt > START_MS ? "idle" : "asked";
    const m: ThreadTell = { type: "egg:thread", thread, state, line: d.line, said: d.said };
    // The words being written are told as they grow; the time on them is not what changed.
    const key = JSON.stringify({ state, line: d.line, said: d.said.map((x) => [x.id, x.text]) });
    if (key === last) return;
    last = key;
    tell(m);
  };
  // The app's state changes many times a second while a hatchling writes: the world is told a few times a second.
  const soon = (): void => { if (!timer) timer = window.setTimeout(say, EVERY_MS); };
  const unwatch = watchState(soon);
  // With nothing changing, the thread still goes from asked to idle when the hatchling never started.
  const tick = window.setInterval(soon, 4000);
  return {
    asked: () => { askedAt = Date.now(); worked = false; soon(); },
    stop: () => { unwatch(); clearInterval(tick); clearTimeout(timer); },
  };
}
