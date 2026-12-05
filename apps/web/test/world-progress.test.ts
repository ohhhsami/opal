import type { WorkItem } from "@egg/schema";
import { expect, it, vi } from "vitest";
import { noteRun, workChanged } from "../src/stage/work.ts";
import { setState } from "../src/state.ts";
import { followWorld } from "../src/views/published/world-progress.ts";
import { talkOf, type ThreadTell } from "../src/views/published/world-thread.ts";

it("keeps a slow world edit visible, follows its own actions, and finishes on the run's status", () => {
  vi.useFakeTimers();
  vi.stubGlobal("window", globalThis);
  vi.stubGlobal("requestAnimationFrame", (fn: () => void) => setTimeout(fn, 1));
  const thread = "w-test";
  const messages: ThreadTell[] = [];
  const follow = followWorld(thread, m => messages.push(m));
  const tick = () => vi.advanceTimersByTime(150);
  const item: WorkItem = { run: "world-progress-test", talk: talkOf(thread), status: "running", title: "Edit", line: null, beside: true };
  try {
    follow.asked();
    workChanged("helper", [{ ...item, run: "elsewhere", talk: talkOf("other") }]);
    vi.advanceTimersByTime(30_000);
    expect(messages.at(-1)?.state).toBe("asked");
    noteRun(item.run, { type: "thinking_delta", text: "private reasoning" });
    workChanged("helper", [item]);
    tick();
    expect(messages.at(-1)?.progress?.label).toBe("Thinking");
    expect(JSON.stringify(messages)).not.toContain("private reasoning");
    noteRun(item.run, { type: "tool_start", id: "save", name: "world", hint: { progress: "Preparing scene" } });
    tick();
    expect(messages.at(-1)?.progress?.label).toBe("Preparing scene");
    noteRun(item.run, { type: "tool_use", id: "save", name: "world", input: {}, label: "Saving scene · main" });
    tick();
    expect(messages.at(-1)?.progress?.steps).toEqual(["Saving scene · main"]);
    workChanged("helper", [{ ...item, status: "done" }]);
    tick();
    workChanged("helper", []);
    vi.advanceTimersByTime(30_000);
    expect(messages.at(-1)?.progress?.label).toBe("Finished");
    follow.asked();
    tick();
    expect(messages.at(-1)?.state).toBe("asked");
  } finally {
    follow.stop();
    setState(() => ({ work: {} }));
    vi.unstubAllGlobals();
    vi.useRealTimers();
  }
});
