import { applyOps } from "../src/data/ops.ts";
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
  it("never puts a card the shop keeps in front of the owner", async () => {
    const { s } = await setup();
    const tools = eggTools(s, { id: "run_x", hatchling: first(s.egg), tree: null });
    const ask = tools.find((t) => t.name === "ask_user")!, offer = tools.find((t) => t.name === "offer")!;
    expect(await ask.handler({ question: "Which card pays?", options: ["Yes, pay with Visa 0002", "No, don't buy it"] })).toMatch(/^Not asked\. Only the owner's cards in Opal pay: none yet\. The card ending 0002/);
    expect(await offer.handler({ question: "Pay now?", choices: [{ label: "Pay", task: "Pay with the saved card ending 0002" }] })).toMatch(/^Not offered\./);
    expect(choice(s)).toBeUndefined();
  });

  it("shows a choice card with Not now, and starts the task when one is picked", async () => {
    const { s } = await setup();
    const started: [string, string][] = [];
    s.stage.onOffer = (h, task) => started.push([h, task]);
    const tool = eggTools(s, { id: "run_x", hatchling: first(s.egg), tree: null }).find((t) => t.name === "offer")!;
    expect(await tool.handler({ question: "Track meals too?", choices: [{ label: "Add a meal log", task: "Add a meal log to Health" }] })).toMatch(/Offer shown/);
    const card = choice(s)!;
    const content = card.content as { options: string[]; askId: string; doer?: string };
    expect(content.options).toEqual(["Add a meal log", "Not now"]);
    // Who does the options, so their buttons say so.
    expect(content.doer).toBe("h_first");
    // The run that made it ends; the offer stays.
    s.stage.dropAsks();
    expect(choice(s)).toBeTruthy();
    expect(s.stage.answer(content.askId, "Add a meal log")).toBe(true);
    expect(started).toEqual([["h_first", "Add a meal log to Health"]]);
    expect(choice(s)).toBeUndefined();
  });

  it("keeps independent decisions attached to their own questions and scopes a decline to one offer", async () => {
    const { s } = await setup();
    const run = "menu-run";
    const requests = s.runs.requests;
    requests.opened(s.stage.thread, "h_first", "Match and save the meal details", run);
    const id = requests.ofRun(run)!;

    const started: string[] = [];
    s.stage.onOffer = (_h, task) => started.push(task);
    const stock = s.stage.offer("Check shop stock?", [{ label: "Check stock", task: "Verify stock for the saved menu" }], "h_first", false, run, "Leave stock unconfirmed");
    const delivery = s.stage.offer("Check delivery?", [{ label: "Check delivery", task: "Verify delivery for the saved menu" }], "h_first", false, run, "Leave delivery unconfirmed");
    s.stage.offer("Check a different menu?", [{ label: "Check it", task: "Check other menu" }], "h_first", false, "other-run");
    s.egg.db.run("INSERT INTO runs(id,hatchling,request,status,started_at) VALUES(?,?,?,'done',?)", run, "h_first", "Match and save the meal details", new Date().toISOString());
    applyOps(s.egg.data, { actor:"h_first", run, reason:"Saved meal details", ops:[{op:"record.create",collection:"c_orders",data:{f_name:"Meal details"}}] });
    await requests.ended(run, { status: "done", merged: false, held: false, said: "I saved the meal details.", cancelled: false }, async () => null);
    expect(requests.inView()).toHaveLength(1);
    expect(requests.inView()[0]).toMatchObject({ id, status: "done", said: "I saved the meal details." });
    expect(requests.pending(s.stage.thread)).toEqual([]);
    expect(requests.get(id)?.questions?.map(q => q.askId)).toEqual([stock, delivery]);
    expect(s.stage.answer(stock, "Leave stock unconfirmed")).toBe(true);
    expect(started).toEqual([]);
    expect(requests.get(id)?.questions?.map(q => q.question)).toEqual(["Check delivery?"]);
    expect(requests.get(id)?.status).toBe("done");
    expect(s.stage.answer(delivery, "Check delivery")).toBe(true);
    expect(started).toEqual(["Verify delivery for the saved menu"]);
    expect(requests.inView()).toEqual([]);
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

  it("Opal is told to look first and to offer what it would otherwise only note", async () => {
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
      expect(brief).toContain("opal-capabilities");
      expect(brief).toContain("ask only what is personal");
      expect(brief).toContain("WebSearch");
    }
    const ask = eggTools(s, { id: "run_x", hatchling: first(egg), tree: null }).find((t) => t.name === "ask_user")!;
    expect(ask.description).toContain("look up first");
  });
});
