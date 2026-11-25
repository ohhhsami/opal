import { describe, expect, it } from "vitest";
import { buildBrief } from "../src/runs/brief.ts";
import { FakeDriver } from "../src/runs/fake.ts";
import { eggTools } from "../src/runs/tools.ts";
import { Services } from "../src/services.ts";
import { first, newEgg } from "./fixture.ts";

const settings = { egg: "Test", agent: "fake" as const, models: { voice: "", drawer: "", thinker: null, helper: null, judge: "" }, sandbox: false };

async function setup() {
  const egg = await newEgg();
  const s = new Services(egg, { driver: new FakeDriver(), settings, keys: {} });
  return { egg, s };
}
const choice = (s: Services) => s.stage.snapshot().cards.find((c) => c.kind === "choice");

describe("offers", () => {
  it("shows a choice card with Not now, and starts the task when one is picked", async () => {
    const { s } = await setup();
    const started: [string, string][] = [];
    s.stage.onOffer = (h, task) => started.push([h, task]);
    const tool = eggTools(s, { id: "run_x", hatchling: first(s.egg), tree: null }).find((t) => t.name === "offer")!;
    expect(await tool.handler({ question: "Track meals too?", choices: [{ label: "Add a meal log", task: "Add a meal log to Health" }] })).toMatch(/Offer shown/);
    expect(await tool.handler({ question: "Again?", choices: [{ label: "x", task: "y" }] })).toMatch(/already/);
    const card = choice(s)!;
    const content = card.content as { options: string[]; askId: string };
    expect(content.options).toEqual(["Add a meal log", "Not now"]);
    // The run that made it ends; the offer stays.
    s.stage.dropAsks();
    expect(choice(s)).toBeTruthy();
    expect(s.stage.answer(content.askId, "Add a meal log")).toBe(true);
    expect(started).toEqual([["h_first", "Add a meal log to Health"]]);
    expect(choice(s)).toBeUndefined();
  });

  it("Not now starts nothing, and a new thread drops the offer", async () => {
    const { s } = await setup();
    const started: string[] = [];
    s.stage.onOffer = (_h, task) => started.push(task);
    const a = s.stage.offer("More?", [{ label: "Yes", task: "do it" }], "h_first");
    expect(s.stage.answer(a, "Not now")).toBe(true);
    s.stage.offer("More?", [{ label: "Yes", task: "do it" }], "h_first");
    s.stage.newThread();
    expect(started).toEqual([]);
    expect(s.egg.db.all("SELECT key FROM meta WHERE key LIKE 'offer:%'")).toEqual([]);
  });

  it("the first hatchling is told to look first and to offer what it would otherwise only note", async () => {
    const { egg } = await setup();
    const brief = buildBrief(first(egg), egg.definition, "");
    expect(brief).toContain("### Look first");
    expect(brief).toContain("offer tool");
    expect(brief).toContain("Writing it only in your notes is not enough");
  });
});
