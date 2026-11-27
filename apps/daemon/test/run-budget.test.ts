import { describe, expect, it } from "vitest";
import { FakeDriver } from "../src/runs/fake.ts";
import { Services } from "../src/services.ts";
import { newEgg } from "./fixture.ts";

const settings = { egg: "Test", agent: "fake" as const, models: { voice: "", drawer: "", thinker: null, helper: null, judge: "" }, sandbox: false, budget: true };
const wren = { id: "h_wren", name: "Wren", job: "Keep orders tidy", kind: "tidier", runs: "local", schedule: "manual", scope: { read: [], write: [], definition: false, internet: false }, approval: { auto: [], ask: [] }, budget: { tokensPerRun: 30000, runsPerDay: 1 }, createdBy: "h_first", why: "x" };

async function spent(driver: FakeDriver) {
  const egg = await newEgg();
  (egg.definition.hatchlings as Record<string, unknown>).h_wren = wren;
  const s = new Services(egg, { driver, settings, keys: {} });
  // Its routines use up the day.
  await s.runs.start({ hatchling: "h_wren", request: "Routine", origin: "schedule" });
  const refused = await s.runs.start({ hatchling: "h_wren", request: "Routine", origin: "schedule" });
  expect(refused?.run.status).toBe("over-budget");
  return s;
}

describe("with Budget off, the default", () => {
  it("refuses no routine and stops no run for cost", async () => {
    const egg = await newEgg();
    (egg.definition.hatchlings as Record<string, unknown>).h_wren = wren;
    const s = new Services(egg, { driver: new FakeDriver([{ say: "One." }, { say: "Two." }, { say: "Long.", tokens: 9_999_999 }]), settings: { ...settings, budget: false }, keys: {} });
    for (let i = 0; i < 3; i++) expect((await s.runs.start({ hatchling: "h_wren", request: "Routine", origin: "schedule" }))?.run.status).toBe("done");
  });
});

describe("the daily run count", () => {
  it("caps routines but never what the owner asks", async () => {
    const s = await spent(new FakeDriver([{ say: "Tidied." }, { say: "Two merged." }]));
    const asked = await s.runs.start({ hatchling: "h_wren", request: "merge the duplicates", origin: "chat" });
    expect(asked?.run.status).toBe("done");
    expect(asked?.text).toBe("Two merged.");
    const pressed = await s.runs.start({ hatchling: "h_wren", request: "Routine", origin: "action" });
    expect(pressed?.run.status).toBe("done");
    // What the owner asked does not use up the routines' day either: the next routine is still refused, not later.
    expect((await s.runs.start({ hatchling: "h_wren", request: "Routine", origin: "schedule" }))?.run.status).toBe("over-budget");
  });

  it("gives a hatchling that asks the same answer the stage shows", async () => {
    const s = await spent(new FakeDriver([{ say: "Tidied." }]));
    const reply = await s.talks.send("h_first", { to: ["h_wren"], text: "What did you find?" }, { depth: 0, waiting: [] });
    expect(reply).toBe("Wren: I have used today's budget.");
  });
});
