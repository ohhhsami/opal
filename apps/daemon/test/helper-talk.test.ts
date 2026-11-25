import { describe, expect, it } from "vitest";
import { speak } from "../src/speak.ts";
import { Services } from "../src/services.ts";
import { FakeDriver } from "../src/runs/fake.ts";
import { newEgg } from "./fixture.ts";

const settings = { egg: "Test", agent: "fake" as const, models: { voice: "", drawer: "", thinker: null, helper: null, judge: "" }, sandbox: false };

describe("a helper's own conversation", () => {
  it("keeps what is said with a helper out of the thread", async () => {
    const s = new Services(await newEgg(), { driver: new FakeDriver(), settings, keys: {} });
    const stage = s.stage;
    stage.bubble("user", "hello first");
    stage.bubble("hatchling", "hi", { hatchling: "h_first" });
    stage.bubble("user", "tidy up", { talk: s.talks.helper("h_tidy") });
    stage.bubble("hatchling", "On it.", { hatchling: "h_tidy" });
    stage.compacted("h_tidy");
    speak(stage, "Done. " + "This sentence is far too long to stay a bubble, so it would have gone on a card in a thread before. ".repeat(2), "h_tidy");
    expect(stage.snapshot().bubbles.map((b) => b.text)).toEqual(["hello first", "hi"]);
    expect(stage.snapshot().cards).toEqual([]);
    const talk = s.talks.bubbles("w.h_tidy");
    expect(talk.map((b) => b.who)).toEqual(["user", "hatchling", "hatchling", "hatchling", "hatchling"]);
    expect(talk.every((b) => b.talk === "w.h_tidy")).toBe(true);
    expect(talk[2]!.mark).toBe("compacted");
    // A new thread does not take it away.
    stage.newThread();
    expect(s.talks.bubbles("w.h_tidy")).toHaveLength(5);
  });
});

describe("hatchlings talking to each other", () => {
  const tidier = { id: "h_tidy", name: "Pip", job: "Keep orders tidy", kind: "tidier", runs: "local", schedule: "manual", scope: { read: [], write: [], definition: false, internet: false }, approval: { auto: [], ask: [] }, budget: { tokensPerRun: 30000, runsPerDay: 20 }, createdBy: "h_first", why: "x" };

  it("puts a message and its reply in their own talk, and does not loop back", async () => {
    const driver = new FakeDriver([
      { calls: [{ tool: "message", args: { to: ["h_tidy"], text: "Any duplicates?" } }], say: "Pip is on it." },
      { calls: [{ tool: "message", args: { to: ["h_first"], text: "Which ones?" } }], say: "Two merged." },
    ]);
    const egg = await newEgg();
    (egg.definition.hatchlings as Record<string, unknown>).h_tidy = tidier;
    const s = new Services(egg, { driver, settings, keys: {} });
    await s.runs.start({ hatchling: "h_first", request: "tidy", origin: "chat" });
    const [pair] = s.talks.list();
    expect(pair).toMatchObject({ id: "p.h_first.h_tidy", kind: "pair", user: false });
    const said = s.talks.bubbles(pair!.id).map((b) => [b.hatchling, b.text]);
    expect(said).toEqual([["h_first", "Any duplicates?"], ["h_tidy", "Which ones?"], ["h_tidy", "Two merged."]]);
    // The first hatchling was not started again while it waited: one prompt each.
    expect(driver.prompts).toHaveLength(2);
    // The thread got only what the first hatchling said to the user.
    expect(s.stage.snapshot().bubbles.map((b) => b.text)).toEqual(["Pip is on it."]);
  });

  it("lets the user start a group, where every hatchling answers", async () => {
    const egg = await newEgg();
    (egg.definition.hatchlings as Record<string, unknown>).h_tidy = tidier;
    const s = new Services(egg, { driver: new FakeDriver([{ say: "One." }, { say: "Two." }]), settings, keys: {} });
    const id = s.talks.between(["h_first", "h_tidy"], true);
    expect(s.talks.between(["h_tidy", "h_first"], true)).toBe(id);
    s.talks.say(id, "Hello both");
    for (let i = 0; i < 40 && s.talks.bubbles(id).length < 3; i++) await new Promise((r) => setTimeout(r, 100));
    expect(s.talks.get(id)).toMatchObject({ kind: "group", user: true });
    expect(s.talks.bubbles(id).map((b) => b.text).sort()).toEqual(["Hello both", "One.", "Two."]);
    expect(s.stage.snapshot().bubbles).toEqual([]);
  });
});
