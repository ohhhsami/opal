// One turn heard twice, by two windows listening at once, each sending its own transcription of it.
import { describe, expect, it } from "vitest";
import type { AgentDriver, DriveOptions, DriveResult } from "../src/runs/driver.ts";
import { Services } from "../src/services.ts";
import { sameTurn } from "../src/stage.ts";
import { newEgg } from "./fixture.ts";

const settings = { egg: "Test", agent: "fake" as const, ears: "local" as const, models: { voice: "", drawer: "", thinker: null, helper: null, judge: "", hear: "" }, sandbox: false };
const until = async (test: () => boolean) => { for (let i = 0; i < 2500 && !test(); i++) await new Promise((r) => setTimeout(r, 8)); expect(test()).toBe(true); };

class CountingDriver implements AgentDriver {
  readonly name = "counting";
  prompts: string[] = [];
  async available() { return { ok: true, detail: "" }; }
  async drive(o: DriveOptions): Promise<DriveResult> { this.prompts.push(o.prompt); return { ok: true, text: "Done.", tokens: 1, session: "s" }; }
}

const a = "look at the news about design this week, especially interviews with designers and short videos from the community about how to choose a font for a new project";
const b = "look at the news about design this week, especially interviews with designers and short videos from the community about how to choose a front for a new project";

describe("a turn heard twice", () => {
  it("is told apart by its words", () => {
    expect(sameTurn("Yep, can you just do this kind of reading module please?", "Yep, can you just do this kind of reading audio please?")).toBe(true);
    expect(sameTurn(a, b)).toBe(true);
    expect(sameTurn("yes", "yes")).toBe(false);
    expect(sameTurn("Add a reading for today", "Track my sleep every night please")).toBe(false);
  });

  it("starts one run and shows one bubble", async () => {
    const driver = new CountingDriver();
    const s = new Services(await newEgg(), { driver, settings, keys: {} });
    s.chat(a);
    await until(() => driver.prompts.length === 1);
    s.chat(b);
    s.stage.bubble("user", b);
    await new Promise((r) => setTimeout(r, 150));
    expect(driver.prompts.length).toBe(1);
    expect(s.stage.snapshot().bubbles.filter((x) => x.who === "user").map((x) => x.text)).toEqual([a]);
    s.chat("And one more thing: track my sleep too");
    await until(() => driver.prompts.length === 2);
  });
});
