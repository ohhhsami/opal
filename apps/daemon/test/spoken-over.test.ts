import { describe, expect, it } from "vitest";
import { Services } from "../src/services.ts";
import { FakeDriver } from "../src/runs/fake.ts";
import { newEgg } from "./fixture.ts";

const settings = { egg: "Test", agent: "fake" as const, ears: "local" as const, models: { voice: "", drawer: "", thinker: null, helper: null, judge: "", hear: "" }, sandbox: false };
/** Until the turn has reached the driver and no run is left going. A run can take a moment to start. */
const settle = async (s: Services, driver: FakeDriver) => { for (let i = 0; i < 1000 && (s.runs.running().length || !driver.prompts.length); i++) await new Promise((r) => setTimeout(r, 10)); };

describe("a reply the user spoke over", () => {
  it("tells the thinker how far its reply had got", async () => {
    const driver = new FakeDriver([{ say: "Monthly it is." }]);
    const s = new Services(await newEgg(), { driver, settings, keys: {} });
    s.chat("No, make it monthly.", "h_first", undefined, "Here is the plan. First a weekly page ```json {");
    await settle(s, driver);
    expect(driver.prompts[0]).toContain("No, make it monthly.");
    expect(driver.prompts[0]).toContain('It had got this far: "Here is the plan. First a weekly page"');
    // No reply was in flight any more, so nothing is added to the thread but the two turns.
    expect(s.stage.snapshot().bubbles.map((b) => b.text)).toEqual(["No, make it monthly.", "Monthly it is."]);
  });

  it("says nothing of it for an ordinary turn", async () => {
    const driver = new FakeDriver([{ say: "Done." }]);
    const s = new Services(await newEgg(), { driver, settings, keys: {} });
    s.chat("Add a page.");
    await settle(s, driver);
    expect(driver.prompts[0]).not.toContain("spoke over");
  });
});
