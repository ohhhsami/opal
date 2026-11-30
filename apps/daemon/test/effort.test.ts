import { describe, expect, it } from "vitest";
import { asksByWords, effortByWords, readTurn } from "../src/runs/effort.ts";

const judge = (choice: string, confidence: number) => async () => [{ type: "choice" as const, name: "turn", choice, confidence }];

describe("how hard a turn is thought about", () => {
  it("reads the words when there is no judge", async () => {
    expect(effortByWords("What day is it?")).toBe("low");
    expect(effortByWords("singapore geylang")).toBe("low");
    expect(effortByWords("Build it")).toBe("medium");
    expect(effortByWords("Okay, I just want to basically set up my own coffee shop and sell beans online")).toBe("medium");
    expect(readTurn(async () => null, "male").effort()).toBe("low");
  });
  it("follows a judge that is sure, and the words when it is not", async () => {
    const sure = readTurn(judge("build", 0.9), "yes please", "Shall I build the coffee module?");
    const unsure = readTurn(judge("build", 0.3), "yes please");
    expect(sure.effort()).toBe("low");
    await sure.asks;
    expect(sure.effort()).toBe("medium");
    await unsure.asks;
    expect(unsure.effort()).toBe("low");
  });
});

describe("whether a turn is work", () => {
  it("takes plain small talk as talk when there is no judge", () => {
    for (const t of ["hey how are you", "Thanks!", "good morning", "lol that's funny", "How's it going today"]) expect(asksByWords(t)).toBe(false);
    for (const t of ["yes", "ok do it", "Add a note to the recipe", "thanks, now build me a tracker", "singapore geylang", "can you fix the date?", "What day is it today?"]) expect(asksByWords(t)).toBe(true);
  });
  it("follows a judge that is sure", async () => {
    expect(await readTurn(judge("talk", 0.9), "add it").asks).toBe(false);
    expect(await readTurn(judge("quick", 0.9), "hi").asks).toBe(true);
    expect(await readTurn(judge("talk", 0.3), "add it").asks).toBe(true);
    expect(await readTurn(async () => null, "hey there").asks).toBe(false);
  });
});
