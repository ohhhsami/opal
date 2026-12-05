// One world's builder follows its own run, including the time before a tool call finishes.
import type { WorkItem } from "@egg/schema";
import type { WorldProgress } from "@egg/schema/own-world";
import { getState, setState, watchState } from "../../state.ts";
import { loadRunLog, readRunLog, watchRunLogs } from "../../stage/work.ts";
import { digest, talkOf, type ThreadTell } from "./world-thread.ts";

type Work = WorkItem & { ended?: number };
export function worldProgress(work: Work, log: ReturnType<typeof readRunLog>, since: number): WorldProgress {
  const status = work.status;
  const phases = { queued: "Queued", checking: "Checking the result", waiting: "Waiting for you", paused: "Paused", done: "Finished", failed: "Edit failed", stopped: "Stopped", "over-budget": "Budget reached" };
  const label = status === "waiting" && work.asking ? work.asking.question : status === "running" ? log.activity || (log.thinking ? "Thinking" : work.line || "Starting Opal") : phases[status];
  return { run: work.run, status, label, since, steps: log.steps.slice(-5), words: status === "running" && log.activity === "Writing a reply" ? log.text.slice(-240) : "" };
}

export function followWorld(thread: string, tell: (m: ThreadTell) => void) {
  const talk = talkOf(thread);
  setState(s => s.talkBubbles[talk] ? {} : { talkBubbles: { ...s.talkBubbles, [talk]: [] } });
  const items = () => Object.values(getState().work).flat().filter(w => w.talk === talk);
  let askedAt = Date.now();
  const finished = (w: Work) => w.ended || ["done", "failed", "stopped", "over-budget"].includes(w.status);
  let skip = new Set(items().filter(finished).map(w => w.run));
  let requested = false;
  let lastProgress: WorldProgress | undefined;
  let last = "", timer = 0;
  const since = Date.now() - 1500;
  const say = () => {
    timer = 0;
    const list = items().filter(w => !skip.has(w.run));
    const work = list.find(w => !w.ended) ?? list[0];
    if (work) {
      loadRunLog(work.run);
      lastProgress = worldProgress(work, readRunLog(work.run), askedAt);
    }
    if (!lastProgress && !requested) return;
    const p = lastProgress;
    const active = p && ["queued", "running", "checking", "waiting", "paused"].includes(p.status);
    const state = p ? active ? "working" : "idle" : "asked";
    const { said } = digest(getState(), talk, since);
    const msg: ThreadTell = { type: "egg:thread", thread, state, progress: p, line: p?.label, said };
    const key = JSON.stringify(msg);
    if (key !== last) { last = key; tell(msg); }
  };
  const soon = () => { if (!timer) timer = window.setTimeout(say, 120); };
  const off = watchState(soon), stopLog = watchRunLogs(soon);
  soon();
  return {
    asked() {
      requested = true;
      skip = new Set(items().filter(finished).map(w => w.run));
      askedAt = Date.now();
      lastProgress = undefined;
      last = "";
      soon();
    },
    stop() { off(); stopLog(); clearTimeout(timer); },
  };
}
