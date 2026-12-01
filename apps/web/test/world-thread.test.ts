// What the world is told of something it asked Egg to make (views/published/world-thread.ts).
import type { Bubble, WorkItem } from "@egg/schema";
import { describe, expect, it } from "vitest";
import { digest, talkOf } from "../src/views/published/world-thread.ts";

const T0 = Date.parse("2026-11-30T10:00:00.000Z");
const at = (seconds: number): string => new Date(T0 + seconds * 1000).toISOString();
const TALK = talkOf("g123abc");
const bubble = (id: string, over: Partial<Bubble>): Bubble => ({ id, who: "hatchling", hatchling: "h_first", talk: TALK, text: id, at: at(10), ...over });
const item = (over: Partial<WorkItem>): WorkItem => ({ run: "run_1", title: "Fruit Pairs", status: "running", line: null, beside: true, talk: TALK, ...over });
const known = (over: Partial<Parameters<typeof digest>[0]> = {}): Parameters<typeof digest>[0] => ({ talkBubbles: {}, work: {}, ...over });

describe("a thread of the world's asking, as Egg tells it", () => {
  it("passes on what the hatchling said in that make conversation since it was asked, and nothing else", () => {
    const d = digest(known({ talkBubbles: {
      [TALK]: [
        bubble("before", { at: at(-60) }),
        bubble("mine", { who: "user" }),
        bubble("said", { text: "Fruit Pairs is online." }),
        bubble("mark", { mark: "compacted" }),
        bubble("more", { text: "Bigger cards.", at: at(20) }),
      ],
      "w.h_other": [bubble("in-a-talk", { talk: "w.h_other" })],
      [talkOf("other1")]: [bubble("another-make", { talk: talkOf("other1") })],
    } }), TALK, T0);
    expect(d.said).toEqual([{ id: "said", text: "Fruit Pairs is online.", at: at(10) }, { id: "more", text: "Bigger cards.", at: at(20) }]);
    expect(d.working).toBe(false);
  });

  it("says the hatchling is at work there and on what", () => {
    const d = digest(known({ work: { h_first: [item({ run: "own", talk: undefined, line: "building a page" }), item({ line: "putting it online" })] } }), TALK, T0);
    expect(d).toEqual({ working: true, line: "putting it online", said: [] });
  });

  it("is at rest when that work is done, paused or ended, or only other work goes on", () => {
    for (const work of [[], [item({ status: "done" })], [item({ status: "paused" })], [item({ ended: 1 } as never)], [item({ talk: undefined })], [item({ talk: talkOf("other1") })]]) expect(digest(known({ work: { h_first: work } }), TALK, T0).working).toBe(false);
    for (const status of ["queued", "running", "checking", "waiting"] as const) expect(digest(known({ work: { h_first: [item({ status })] } }), TALK, T0).working).toBe(true);
  });
});
