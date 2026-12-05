import { expect, it, vi } from "vitest";
import type { VoiceCue } from "@egg/schema";
import { earlyCue } from "../src/stage/early-cue.ts";

function setup() {
  const pending = new Map<string, (cue: VoiceCue | null) => void>();
  const decide = vi.fn((text: string) => new Promise<VoiceCue | null>(resolve => pending.set(text, resolve)));
  const play = vi.fn((_cue: VoiceCue) => true), stop = vi.fn();
  const c = earlyCue({ decide, play, stop });
  c.start();
  const answer = async (text: string, cue: VoiceCue | null) => { pending.get(text)!(cue); await Promise.resolve(); };
  return { c, play, stop, decide, answer };
}

it("prepares during speech and plays a stable choice once at the real pause, before final STT", async () => {
  const { c, play, decide, answer } = setup();
  c.draft("I got promoted"); c.draft("I got promoted!");
  await answer("I got promoted", "celebration");
  expect(play).not.toHaveBeenCalled();
  c.pause();
  expect(play).toHaveBeenCalledExactlyOnceWith("celebration");
  c.draft("I got promoted."); c.draft("");
  expect(c.finish()).toBe("celebration");
  expect(decide).toHaveBeenCalledTimes(1);
});

it("reanalyzes a changed ending and ignores an obsolete result", async () => {
  const { c, play, answer } = setup();
  c.draft("I like it");
  c.pause(); c.draft("I like it less than before");
  await answer("I like it", "celebration");
  expect(play).not.toHaveBeenCalled();
  await answer("I like it less than before", "disappointment");
  expect(play).toHaveBeenCalledExactlyOnceWith("disappointment");
});

it("uses the final stretch of a short utterance and waits for confirmation of a changing draft", async () => {
  const { c, play, answer } = setup();
  c.draft("yes please"); await answer("yes please", "agreement");
  c.pause(); expect(play).not.toHaveBeenCalled();
  c.draft("Yes please.");
  expect(play).toHaveBeenCalledExactlyOnceWith("agreement");
  c.finish(); c.start(); c.pause(); c.draft("Okay");
  await answer("Okay", "agreement");
  expect(c.finish()).toBe("agreement");
});

it("drops late results on resumption, cancellation and turn submission", async () => {
  for (const end of ["start", "cancel", "finish"] as const) {
    const { c, play, answer } = setup();
    c.draft("this is frustrating"); c.pause(); c[end]();
    await answer("this is frustrating", "complaint");
    expect(play).not.toHaveBeenCalled();
  }
});

it("cuts the clip when speech resumes and gives at most one receipt per joined turn", async () => {
  const { c, play, stop, answer } = setup();
  c.pause(); c.draft("this is frustrating"); await answer("this is frustrating", "complaint");
  stop.mockClear(); c.start();
  expect(stop).toHaveBeenCalledOnce();
  c.pause(); c.draft("this is frustrating to use");
  expect(play).toHaveBeenCalledTimes(1);
  expect(c.finish()).toBe("complaint");
});

it("records only clips that actually started, leaving a ready answer or silence alone", async () => {
  const { c, play, answer } = setup();
  play.mockReturnValue(false);
  c.pause(); c.draft("change the date"); await answer("change the date", "request");
  expect(c.finish()).toBeUndefined();
  c.start(); c.pause(); c.draft("what time is it"); await answer("what time is it", null);
  expect(play).toHaveBeenCalledTimes(1);
});

it("plays a clear request at submission when the judge is late, and honors a timely silent decision", async () => {
  for (const silent of [false, true]) {
    const { c, play, answer } = setup();
    c.pause(); c.draft("Move the review to Monday.");
    if (silent) await answer("Move the review to Monday.", null);
    c.draft("");
    expect(c.finish("Move the review to Monday.")).toBe(silent ? undefined : "request");
    if (!silent) await answer("Move the review to Monday.", "agreement");
    expect(play).toHaveBeenCalledTimes(silent ? 0 : 1);
  }
});

it("retries the chosen clip at submission if playback became ready during the pause", async () => {
  const { c, play, answer } = setup();
  c.pause(); c.draft("My train was cancelled.");
  play.mockReturnValueOnce(false);
  await answer("My train was cancelled.", "disappointment");
  c.draft("");
  expect(c.finish("My train was cancelled.")).toBe("disappointment");
  expect(play.mock.calls).toEqual([["disappointment"], ["disappointment"]]);
});
