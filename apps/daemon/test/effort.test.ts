import { describe, expect, it } from "vitest";
import { asksByWords, effortByWords, readTurn, tierOfWork } from "../src/runs/effort.ts";

const judge = (choice: string, confidence: number) => async () => [{ type: "choice" as const, name: "turn", choice, confidence }];

describe("how hard a turn is thought about", () => {
  it("reads the words when there is no judge", async () => {
    expect(effortByWords("What day is it?")).toBe("low");
    expect(effortByWords("singapore geylang")).toBe("low");
    expect(effortByWords("Build it")).toBe("high");
    expect(effortByWords("Okay, I just want to basically set up my own coffee shop and sell beans online")).toBe("high");
    expect(effortByWords("Okay so the numbers on the left are wrong, they should add the tax before the total")).toBe("medium");
    expect(readTurn(async () => null, "male").effort()).toBe("low");
  });
  it("follows a judge that is sure, and the words when it is not", async () => {
    const sure = readTurn(judge("think", 0.9), "yes please", "Shall I build the coffee module?");
    const unsure = readTurn(judge("think", 0.3), "yes please");
    expect(sure.effort()).toBe("low");
    await sure.asks;
    expect(sure.effort()).toBe("high");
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
    expect(await readTurn(judge("clear", 0.9), "hi").asks).toBe(true);
    expect(await readTurn(judge("talk", 0.3), "add it").asks).toBe(true);
    expect(await readTurn(async () => null, "hey there").asks).toBe(false);
  });
});

describe("how much thinking handed work needs", () => {
  it("reads the four tiers from the judge, and the words without it", async () => {
    for (const [choice, tier] of [["clear", "low"], ["some", "medium"], ["think", "high"], ["complex", "max"]] as const) expect(await tierOfWork(judge(choice, 0.9), "x")).toBe(tier);
    expect(await tierOfWork(async () => null, "Rename the field")).toBe("low");
    expect(await tierOfWork(judge("complex", 0.2), "Build the recipe page")).toBe("high");
  });
});
