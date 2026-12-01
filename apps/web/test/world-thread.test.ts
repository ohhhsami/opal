// What the world is told of something it asked the first hatchling for (views/published/world-thread.ts).
import type { Bubble } from "@egg/schema";
import { describe, expect, it } from "vitest";
import { digest } from "../src/views/published/world-thread.ts";

const T0 = Date.parse("2026-11-30T10:00:00.000Z");
const at = (seconds: number): string => new Date(T0 + seconds * 1000).toISOString();
const bubble = (id: string, over: Partial<Bubble>): Bubble => ({ id, who: "hatchling", text: id, at: at(10), ...over });
const known = (over: Partial<Parameters<typeof digest>[0]> = {}): Parameters<typeof digest>[0] => ({ bubbles: [], running: {}, activity: {}, live: {}, ...over });

describe("a thread of the world's asking, as Egg tells it", () => {
  it("passes on what the first hatchling said to the owner since it was asked, and nothing else", () => {
    const d = digest(known({ bubbles: [
      bubble("before", { at: at(-60) }),
      bubble("mine", { who: "user" }),
      bubble("said", { text: "Fruit Pairs is online." }),
      bubble("helper", { hatchling: "h_other" }),
      bubble("in-a-talk", { talk: "w.h_other" }),
      bubble("mark", { mark: "compacted" }),
      bubble("first", { hatchling: "h_first", text: "Bigger cards.", at: at(20) }),
    ] }), T0, at(30));
    expect(d.said).toEqual([{ id: "said", text: "Fruit Pairs is online.", at: at(10) }, { id: "first", text: "Bigger cards.", at: at(20) }]);
    expect(d.working).toBe(false);
  });

  it("says the hatchling is at work, on what, and the words it is writing now", () => {
    const d = digest(known({ running: { h_first: "running", h_other: "running" }, activity: { h_first: "putting it online", h_other: "reading" }, live: { h_first: "Almost " } }), T0, at(30));
    expect(d).toEqual({ working: true, line: "putting it online", said: [{ id: "writing", text: "Almost", at: at(30) }] });
  });

  it("is at rest when the first hatchling is done, paused, or it is another that works", () => {
    for (const running of [{}, { h_first: "done" }, { h_first: "paused" }, { h_other: "running" }] as Record<string, never>[]) expect(digest(known({ running }), T0, at(30)).working).toBe(false);
    for (const status of ["queued", "running", "checking", "waiting"]) expect(digest(known({ running: { h_first: status } as never }), T0, at(30)).working).toBe(true);
  });
});
