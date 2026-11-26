import type { JudgeAnswer } from "@egg/schema";
import { describe, expect, it } from "vitest";
import { FakeDriver } from "../src/runs/fake.ts";
import { Services } from "../src/services.ts";
import { newEgg } from "./fixture.ts";

const settings = { egg: "Test", agent: "fake" as const, models: { voice: "", drawer: "", thinker: null, helper: null, judge: "" }, sandbox: false };

/** A judge that answers yes, with this confidence, when the talk it is shown contains the word and the item is the one named. */
async function setup(word: string, probability = 0.95, only = "") {
  const egg = await newEgg();
  const s = new Services(egg, { driver: new FakeDriver(), settings, keys: {} });
  const asked: string[] = [];
  s.judge = async (state, questions) => {
    asked.push(state);
    return questions.map((q): JudgeAnswer => ({ type: "yesno", name: q.name, probability: q.name === "unwanted" && state.includes(word) && state.includes(`Waiting item: ${only}`) ? probability : 0.05 }));
  };
  const propose = (title: string) => s.proposals.create({ hatchling: "h_first", kind: "question", title, why: "asked for", payload: {} });
  return { s, asked, propose };
}
// Bubbles are ordered by their time, to the millisecond.
const tick = () => new Promise((r) => setTimeout(r, 3));

describe("withdrawing what the talk has left behind", () => {
  it("takes back a proposal the user has since turned away from, and leaves the others", async () => {
    const { s, propose } = await setup("forget the budget", 0.95, "Add a budget page");
    const budget = propose("Add a budget page");
    const meals = propose("Add a meal log");
    await tick();
    s.stage.bubble("user", "Actually forget the budget, I track that elsewhere");
    expect(await s.withdraw.check()).toEqual(["Add a budget page"]);
    expect(s.proposals.get(budget.id)?.status).toBe("stale");
    expect(s.proposals.get(meals.id)?.status).toBe("waiting");
  });

  it("asks nothing until the user has said something since, and never twice about the same talk", async () => {
    const { s, asked, propose } = await setup("never");
    const p = propose("Add a budget page");
    await tick();
    expect(await s.withdraw.check()).toEqual([]);
    s.stage.bubble("hatchling", "Here is the plan", { hatchling: "h_first" });
    await s.withdraw.check();
    expect(asked).toEqual([]);
    s.stage.bubble("user", "Looks good");
    await s.withdraw.check();
    await s.withdraw.check();
    expect(asked).toHaveLength(1);
    expect(asked[0]).toContain("Waiting item: Add a budget page");
    expect(asked[0]).toContain("User: Looks good");
    expect(s.proposals.get(p.id)?.status).toBe("waiting");
  });

  it("keeps what the judge is unsure about, and everything when there is no judge", async () => {
    const unsure = await setup("drop it", 0.7);
    const p = unsure.propose("Add a budget page");
    await tick();
    unsure.s.stage.bubble("user", "maybe drop it");
    expect(await unsure.s.withdraw.check()).toEqual([]);
    expect(unsure.s.proposals.get(p.id)?.status).toBe("waiting");

    const none = await setup("drop it");
    none.s.judge = async () => null;
    const q = none.propose("Add a budget page");
    await tick();
    none.s.stage.bubble("user", "drop it");
    expect(await none.s.withdraw.check()).toEqual([]);
    expect(none.s.proposals.get(q.id)?.status).toBe("waiting");
  });

  it("takes back an offer too", async () => {
    const { s } = await setup("no meals");
    const started: string[] = [];
    s.stage.onOffer = (_h, task) => started.push(task);
    const askId = s.stage.offer("Track meals too?", [{ label: "Add a meal log", task: "Add a meal log" }], "h_first");
    await tick();
    s.stage.bubble("user", "no meals, I only care about sleep");
    expect(await s.withdraw.check()).toEqual(["Track meals too?"]);
    expect(s.stage.snapshot().cards.find((c) => c.kind === "choice")).toBeUndefined();
    expect(s.stage.answer(askId, "Add a meal log")).toBe(false);
    expect(started).toEqual([]);
  });
});
