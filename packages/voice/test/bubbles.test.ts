import { describe, expect, it } from "vitest";
import { MAX_WORDS, bubbler, speech, splitLong, toBubbles } from "../src/bubbles.ts";

const count = (text: string) => text.split(/\s+/).length;

describe("bubbles", () => {
  it("closes a bubble at each sentence end", () => {
    const b = bubbler();
    expect(b.push("hatchling", "Here is your", 0)).toEqual([]);
    expect(b.draft("hatchling")).toBe("Here is your");
    expect(b.push("hatchling", " week. Three things", 10)).toEqual([{ who: "hatchling", text: "Here is your week." }]);
    expect(b.push("hatchling", " are due! ", 20)).toEqual([{ who: "hatchling", text: "Three things are due!" }]);
  });

  it("drops bracketed sounds, even when they arrive in pieces", () => {
    const b = bubbler();
    expect(b.push("user", "[inhale] [bre", 0)).toEqual([]);
    expect(b.draft("user")).toBe("");
    expect(b.push("user", "ath] [exhale]", 10)).toEqual([]);
    expect(b.flush("user")).toEqual([]);
    expect(b.push("user", "Add [cough] milk. ", 20)).toEqual([{ who: "user", text: "Add milk." }]);
    expect(speech("] [breath] [exhale")).toBe("");
  });

  it("does not split inside a number", () => {
    const b = bubbler();
    expect(b.push("user", "It costs 3.5 pounds", 0)).toEqual([]);
    expect(b.flush("user")).toEqual([{ who: "user", text: "It costs 3.5 pounds" }]);
  });

  it("closes a bubble after a pause", () => {
    const b = bubbler({ pauseMs: 900 });
    b.push("user", "add milk to the list", 0);
    expect(b.tick(500)).toEqual([]);
    expect(b.tick(900)).toEqual([{ who: "user", text: "add milk to the list" }]);
    expect(b.tick(2000)).toEqual([]);
  });

  it("keeps the two speakers apart", () => {
    const b = bubbler();
    b.push("user", "what is", 0);
    b.push("hatchling", "Let me", 0);
    b.push("user", " due today?", 1);
    expect(b.push("hatchling", " look. ", 2)).toEqual([{ who: "hatchling", text: "Let me look." }]);
    expect(b.flush()).toEqual([{ who: "user", text: "what is due today?" }]);
  });

  it("splits long sentences into even pieces of at most 16 words", () => {
    const long = Array.from({ length: 40 }, (_, i) => `w${i}`).join(" ") + ".";
    const pieces = toBubbles(long);
    expect(pieces.length).toBe(3);
    for (const p of pieces) expect(count(p)).toBeLessThanOrEqual(MAX_WORDS);
    expect(pieces.join(" ")).toBe(long);
    expect(splitLong("one two three four five six seven eight, nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen")[0]).toMatch(/eight,$/);
  });

  it("closes bubbles in a run with no punctuation", () => {
    const b = bubbler();
    const out = [];
    for (let i = 0; i < 50; i++) out.push(...b.push("user", ` word${i}`, i));
    out.push(...b.flush("user"));
    expect(out.length).toBeGreaterThanOrEqual(3);
    for (const o of out) expect(count(o.text)).toBeLessThanOrEqual(MAX_WORDS);
    expect(out.map((o) => o.text).join(" ")).toBe(Array.from({ length: 50 }, (_, i) => `word${i}`).join(" "));
  });
});
