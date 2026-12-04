import { emptyDefinition, FIRST_HATCHLING } from "@egg/schema";
import { expect, it } from "vitest";
import { type Judge, noJudge } from "../src/judges/index.ts";
import { voiceTopic } from "../src/voice/topic.ts";

const def = emptyDefinition();
def.hatchlings = { h_first: FIRST_HATCHLING };
for (const module of ["travel", "budget"]) {
  const id = "h_" + module;
  def.hatchlings[id] = { ...FIRST_HATCHLING, kind: "keeper", id, module, job: "Look after " + module };
}
const choose = (choice: string, confidence = 1): Judge => async () => [{ type: "choice", name: "speaker", choice, confidence }];

it("suggests a confident specialist or Opal, leaving uncertainty with the speaker", async () => {
  const ask = (judge: Judge) => voiceTopic(def, judge, "h_travel", "How much did I spend last week?");
  expect(await ask(choose("h_budget"))).toBe("h_budget");
  expect(await ask(choose("h_first"))).toBe("h_first");
  for (const judge of [choose("h_travel"), choose("h_gone"), choose("h_budget", 0.55), noJudge]) expect(await ask(judge)).toBeNull();
});

it("recognises a single module without a judge and leaves mixed topics alone", async () => {
  expect(await voiceTopic(def, noJudge, "h_travel", "Show my budget.")).toBe("h_budget");
  expect(await voiceTopic(def, noJudge, "h_travel", "Show my travel budget.")).toBeNull();
  expect(await voiceTopic(def, noJudge, "h_first", "Show my budget.")).toBeNull();
});
