import { expect, it, vi } from "vitest";
import { VOICE_CUES, VOICE_CUE_GROUPS, type VoiceCueGroup, type VoiceCue } from "@egg/schema";
import { earlyCue } from "../src/stage/early-cue.ts";

function setup() {
  const pending = new Map<string, (cue: VoiceCueGroup | null) => void>();
  const decide = vi.fn((text: string) => new Promise<VoiceCueGroup | null>(resolve => pending.set(text, resolve)));
  const play = vi.fn((_cue: VoiceCue) => true), stop = vi.fn();
  const c = earlyCue({ decide, play, stop });
  c.start();
  const answer = async (text: string, cue: VoiceCueGroup | null) => { pending.get(text)!(cue); await Promise.resolve(); };
  return { c, play, stop, decide, answer };
}

it("prepares during speech and plays a stable choice once at the real pause, before final STT", async () => {
  const { c, play, decide, answer } = setup();
  c.draft("I got promoted"); c.draft("I got promoted!");
  await answer("I got promoted", "celebration");
  expect(play).not.toHaveBeenCalled();
  c.pause();
  expect(play).toHaveBeenCalledExactlyOnceWith("celebration", false);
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
  expect(play).toHaveBeenCalledExactlyOnceWith("disappointment", false);
});

it("uses the final stretch of a short utterance and waits for confirmation of a changing draft", async () => {
  const { c, play, answer } = setup();
  c.draft("yes please"); await answer("yes please", "agreement");
  c.pause(); expect(play).not.toHaveBeenCalled();
  c.draft("Yes please.");
  expect(play).toHaveBeenCalledExactlyOnceWith("agreement", false);
  c.finish(); c.start(); c.pause(); c.draft("Okay");
  await answer("Okay", "agreement");
  expect(c.finish()).toBe("agreement-2");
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
  expect(stop).not.toHaveBeenCalled();
  c.draft(""); c.draft("this is frustrating");
  expect(stop).not.toHaveBeenCalled();
  c.draft("this is frustrating to use");
  expect(stop).toHaveBeenCalledOnce();
  c.pause();
  expect(play).toHaveBeenCalledTimes(1);
  expect(c.finish()).toBe("complaint");
});

it("uses a neutral acknowledgment for any accepted words when the decision is late", async () => {
  for (const text of ["How does drift affect the tides?", "Purple gears again.", "¿Y mañana?", "Thank you!"]) {
    const { c, play, decide, answer } = setup();
    c.draft(text); c.pause(); c.draft(text); c.draft("");
    expect(c.finish(text)).toBe("neutral-v2");
    expect(decide).toHaveBeenCalledWith(text);
    await answer(text, "complaint");
    expect(play.mock.calls).toEqual([["neutral-v2", true]]);
  }
});

it("preserves a timely model choice for a question and uses neutral if no decision is available", async () => {
  for (const choice of ["question", null] as const) {
    const { c, play, answer } = setup();
    const text = "Where do the swallows go?";
    c.pause(); c.draft(text); await answer(text, choice);
    expect(c.finish(text)).toBe(choice ?? "neutral-v2");
    expect(play).toHaveBeenCalledExactlyOnceWith(choice ?? "neutral-v2", false);
  }
});

it("can still display the receipt at submission if audio was unavailable at the pause", async () => {
  const { c, play, answer } = setup();
  const text = "Wouldn't that be something?";
  play.mockReturnValueOnce(false);
  c.pause(); c.draft(text); await answer(text, "worry"); c.draft("");
  expect(c.finish(text)).toBe("worry");
  expect(play.mock.calls).toEqual([["worry", false], ["worry", true]]);
});

it("retries the chosen clip at submission if playback became ready during the pause", async () => {
  const { c, play, answer } = setup();
  c.pause(); c.draft("My train was cancelled.");
  play.mockReturnValueOnce(false);
  await answer("My train was cancelled.", "disappointment");
  c.draft("");
  expect(c.finish("My train was cancelled.")).toBe("disappointment");
  expect(play.mock.calls).toEqual([["disappointment", false], ["disappointment", true]]);
});

it("cycles independently through five lines for each use case, including the neutral fallback", async () => {
  const { c, answer } = setup();
  const groups = Object.keys(VOICE_CUE_GROUPS) as VoiceCueGroup[];
  for (let turn = 0; turn < 6; turn++) {
    for (const group of groups) {
      c.start();
      c.draft("Another turn");
      if (group !== "neutral") await answer("Another turn", group);
      const receipt = c.finish("Another turn")!;
      const lines = VOICE_CUE_GROUPS[group].lines;
      expect(new Set(lines).size).toBe(5);
      expect(VOICE_CUES[receipt].text).toBe(lines[turn % 5]);
    }
  }
});

it("uses spoken words for every active acknowledgment", () => {
  for (const { text } of Object.values(VOICE_CUES)) {
    expect(text).not.toMatch(/\b(?:hm+|m{2,}|uh|huh|um|ah|oh|ya)\b/i);
  }
});
