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

  it("takes several options in one turn, and words of the owner's own as a task", async () => {
    const { s } = await setup();
    const started: string[] = [];
    s.stage.onOffer = (_h, task) => started.push(task);
    const a = s.stage.offer("More?", [{ label: "Meals", task: "add meals" }, { label: "Sleep", task: "add sleep" }], "h_first", true);
    expect((choice(s)!.content as { several?: boolean }).several).toBe(true);
    expect(s.stage.answer(a, ["Meals", "Sleep", "Not now"])).toBe(true);
    const b = s.stage.offer("More?", [{ label: "Meals", task: "add meals" }], "h_first");
    expect(s.stage.answer(b, ["  track water  "])).toBe(true);
    expect(started).toEqual(["add meals\n\nadd sleep", "track water"]);
  });

  it("a question takes several options, or the owner's own words", async () => {
    const { s } = await setup();
    const tool = eggTools(s, { id: "run_x", hatchling: first(s.egg), tree: null }).find((t) => t.name === "ask_user")!;
    const asked = tool.handler({ question: "Which days?", options: ["Mon", "Tue", "Wed"], several: true });
    const content = choice(s)!.content as { askId: string; several?: boolean };
    expect(content.several).toBe(true);
    expect(s.stage.answer(content.askId, ["Mon", "Wed", "weekends too"])).toBe(true);
    expect(await asked).toBe("The user answered: Mon, Wed, weekends too");
    expect(s.stage.answer("ask_none", [" "])).toBe(false);
  });

  it("Chief is told to look first and to offer what it would otherwise only note", async () => {
    const { egg } = await setup();
    const brief = buildBrief(first(egg), egg.definition, "");
    expect(brief).toContain("### Look first");
    expect(brief).toContain("offer tool");
    expect(brief).toContain("Writing it only in your notes is not enough");
  });

  it("a hatchling finds out what can be found and asks only what is personal", async () => {
    const { s, egg } = await setup();
    const keeper = { ...first(egg), id: "h_k", kind: "keeper" as const, scope: { ...first(egg).scope, internet: false as const } };
    for (const h of [first(egg), keeper]) {
      const brief = buildBrief(h, egg.definition, "");
      expect(brief).toContain("ask only what is personal");
      expect(brief).toContain("WebSearch");
    }
    const ask = eggTools(s, { id: "run_x", hatchling: first(egg), tree: null }).find((t) => t.name === "ask_user")!;
    expect(ask.description).toContain("look up first");
  });
});
