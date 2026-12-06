import { describe, expect, it } from "vitest";
import type { AgentDriver, DriveOptions, DriveResult } from "../src/runs/driver.ts";
import { Services } from "../src/services.ts";
import { newEgg } from "./fixture.ts";

const settings = { egg: "Test", agent: "fake" as const, models: { voice: "", drawer: "", thinker: null, helper: null, judge: "" }, sandbox: false };

/** A reader that answers what `reply` makes of the prompt it is shown, and keeps every call it got. */
class Reader implements AgentDriver {
  readonly name = "claude";
  calls: DriveOptions[] = [];
  constructor(private reply: (prompt: string) => string, private ok = true) {}
  async available() { return { ok: true, detail: "scripted" }; }
  async drive(o: DriveOptions): Promise<DriveResult> {
    this.calls.push(o);
    return { ok: this.ok, text: this.reply(o.prompt), tokens: 50, usage: [{ model: "haiku", input: 40, output: 10, cacheRead: 0, cacheWrite: 0, billed: "plan" }] };
  }
}
const idOf = (prompt: string, title: string) => prompt.match(new RegExp(`- id (\\S+), raised \\S+ ${title}`))?.[1] ?? "";

/** The reader takes back the item with this title, once the talk it is shown contains the word. */
async function setup(word: string, title = "", reply?: (prompt: string) => string, ok = true) {
  const egg = await newEgg();
  const driver = new Reader(reply ?? ((p) => (p.includes(word) ? `{"withdraw": ["${idOf(p, title)}"]}` : `{"withdraw": []}`)), ok);
  const s = new Services(egg, { driver, settings, keys: {} });
  const propose = (t: string) => s.proposals.create({ hatchling: "h_first", kind: "question", title: t, why: "asked for", payload: {} });
  return { s, driver, propose };
}
// Bubbles are ordered by their time, to the millisecond.
const tick = () => new Promise((r) => setTimeout(r, 3));

describe("withdrawing what the talk has left behind", () => {
  it("takes back a proposal the user has since turned away from, and leaves the others", async () => {
    const { s, driver, propose } = await setup("forget the budget", "Add a budget page");
    const budget = propose("Add a budget page");
    const meals = propose("Add a meal log");
    await tick();
    s.stage.bubble("user", "Actually forget the budget, I track that elsewhere");
    expect(await s.withdraw.check()).toEqual(["Add a budget page"]);
    expect(s.proposals.get(budget.id)?.status).toBe("stale");
    expect(s.proposals.get(meals.id)?.status).toBe("waiting");
    // One read for everything that waits, on the agent's small model, with no tools and nothing to write.
    expect(driver.calls).toHaveLength(1);
    expect(driver.calls[0]).toMatchObject({ model: "claude-haiku-5-5", tools: [], writes: false, network: [], resume: null });
    expect(driver.calls[0]!.prompt).toContain("Add a meal log");
    expect(s.spend.report("day").total.tokens).toBe(50);
  });

  it("reads nothing until the user has said something since, and never the same talk twice", async () => {
    const { s, driver, propose } = await setup("never");
    const p = propose("Add a budget page");
    await tick();
    expect(await s.withdraw.check()).toEqual([]);
    s.stage.bubble("hatchling", "Here is the plan", { hatchling: "h_first" });
    await s.withdraw.check();
    expect(driver.calls).toEqual([]);
    s.stage.bubble("user", "Looks good");
    await s.withdraw.check();
    await s.withdraw.check();
    expect(driver.calls).toHaveLength(1);
    expect(driver.calls[0]!.prompt).toContain("Add a budget page (asked for)");
    expect(driver.calls[0]!.prompt).toContain("User: Looks good");
    expect(s.proposals.get(p.id)?.status).toBe("waiting");
  });

  it("keeps everything when the reader fails, rambles, or names something that is not waiting", async () => {
    for (const [reply, ok] of [[`{"withdraw": ["pr_other"]}`, true], ["I think the budget one could go.", true], [`{"withdraw": ["ID"]}`, false]] as const) {
      const { s, propose } = await setup("", "", (p) => reply.replace("ID", idOf(p, "Add a budget page")), ok);
      const p = propose("Add a budget page");
      await tick();
      s.stage.bubble("user", "drop it");
      expect(await s.withdraw.check()).toEqual([]);
      expect(s.proposals.get(p.id)?.status).toBe("waiting");
    }
  });

  it("takes back an offer too", async () => {
    const { s } = await setup("no meals", "Track meals too\\?");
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
