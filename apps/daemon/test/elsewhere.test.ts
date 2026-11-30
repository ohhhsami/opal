import { describe, expect, it } from "vitest";
import type { AgentDriver, DriveOptions, DriveResult } from "../src/runs/driver.ts";
import { Services } from "../src/services.ts";
import { newEgg } from "./fixture.ts";

const settings = { egg: "Test", agent: "fake" as const, ears: "local" as const, models: { voice: "", drawer: "", thinker: null, helper: null, judge: "", hear: "" }, sandbox: false };
const until = async (test: () => boolean) => { for (let i = 0; i < 2500 && !test(); i++) await new Promise((r) => setTimeout(r, 8)); expect(test()).toBe(true); };

class SlowDriver implements AgentDriver {
  readonly name = "slow";
  drives: { prompt: string; tools: DriveOptions["tools"]; emit: DriveOptions["onEvent"]; finish: (say: string) => void }[] = [];
  async available() { return { ok: true, detail: "" }; }
  drive(o: DriveOptions): Promise<DriveResult> {
    return new Promise((resolve) => {
      const d = { prompt: o.prompt, tools: o.tools, emit: o.onEvent, finish: (say: string) => { o.onEvent({ type: "text_delta", text: say }); resolve({ ok: true, text: say, tokens: 10, session: `s${this.drives.indexOf(d)}` }); } };
      this.drives.push(d);
      o.signal.addEventListener("abort", () => resolve({ ok: false, text: "", tokens: 5, session: null }), { once: true });
    });
  }
}

describe("work that cannot see other work can look", () => {
  it("shows a run beside the other work, what it has done, and the other conversations", async () => {
    const driver = new SlowDriver();
    const s = new Services(await newEgg(), { driver, settings, keys: {} } as never);
    const first = s.stage.thread;
    s.stage.bubble("user", "I was born in York on 1 January 2000.");
    s.stage.newThread();
    s.chat("Research coffee roasters in Melbourne for my shop.");
    await until(() => driver.drives.length === 1);
    driver.drives[0]!.emit({ type: "tool_use", id: "1", name: "WebSearch", input: {}, label: "searching the web" });
    driver.drives[0]!.emit({ type: "text_delta", text: "Roaster A and Roaster B look best." });
    s.chat("Separately, plan a three day gym routine for me.");
    await until(() => driver.drives.length === 2);
    const look = driver.drives[1]!.tools.find((t) => t.name === "other_work")!;
    expect(driver.drives[1]!.prompt).toContain("call other_work");
    const all = String(await look.handler({}));
    expect(all).toContain("In flight beside you:");
    expect(all).toContain("Research coffee roasters in Melbourne");
    expect(all).toContain("now: searching the web");
    expect(all).toContain("Roaster A and Roaster B");
    expect(all).toContain(`${first}:`);
    expect(String(await look.handler({ thread: first }))).toContain("born in York");
    expect(String(await look.handler({ thread: "t_nowhere" }))).toBe("No such conversation.");
    const coffee = s.runs.running("h_first")[0]!.id;
    expect(String(await look.handler({ run: coffee }))).toContain("Steps: searching the web");
    driver.drives[0]!.finish("Done.");
    driver.drives[1]!.finish("Planned.");
    await until(() => s.runs.running().length === 0);
    // Finished work stays readable from the conversation it was asked in.
    s.chat("What did you find?");
    await until(() => driver.drives.length === 3);
    const after = String(await driver.drives[2]!.tools.find((t) => t.name === "other_work")!.handler({}));
    expect(after).toContain("Finished in this conversation");
    expect(after).toContain("Research coffee roasters");
    driver.drives[2]!.finish("Both done.");
    await until(() => s.runs.running().length === 0);
  });
});
