import { describe, expect, it } from "vitest";
import { effortByWords, turnEffort } from "../src/runs/effort.ts";

describe("how hard a turn is thought about", () => {
  it("reads the words when there is no judge", async () => {
    expect(effortByWords("What day is it?")).toBe("low");
    expect(effortByWords("singapore geylang")).toBe("low");
    expect(effortByWords("Build it")).toBe("medium");
    expect(effortByWords("Okay, I just want to basically set up my own coffee shop and sell beans online")).toBe("medium");
    expect(turnEffort(async () => null, "male")()).toBe("low");
  });
  it("follows a judge that is sure, and the words when it is not", async () => {
    const judge = (choice: string, confidence: number) => async () => [{ type: "choice" as const, name: "effort", choice, confidence }];
    const sure = turnEffort(judge("medium", 0.9), "yes please", "Shall I build the coffee module?");
    const unsure = turnEffort(judge("medium", 0.3), "yes please");
    expect(sure()).toBe("low");
    await Promise.resolve();
    expect(sure()).toBe("medium");
    expect(unsure()).toBe("low");
  });
});
