import { describe, expect, it } from "vitest";
import type { AgentDriver, DriveOptions, DriveResult } from "../src/runs/driver.ts";
import { Services } from "../src/services.ts";
import { newEgg } from "./fixture.ts";

const settings = { egg: "Test", agent: "fake" as const, ears: "local" as const, models: { voice: "", drawer: "", thinker: null, helper: null, judge: "", hear: "" }, sandbox: false };
const until = async (test: () => boolean) => { for (let i = 0; i < 2500 && !test(); i++) await new Promise((r) => setTimeout(r, 8)); expect(test()).toBe(true); };

class SlowDriver implements AgentDriver {
  readonly name = "slow";
  drives: { finish: (say: string, ok?: boolean) => void }[] = [];
  async available() { return { ok: true, detail: "" }; }
  drive(o: DriveOptions): Promise<DriveResult> {
    return new Promise((resolve) => {
      const d = { finish: (say: string, ok = true) => resolve({ ok, text: say, tokens: 10, session: `s${this.drives.indexOf(d)}`, ...(ok ? {} : { error: "broke" }) }) };
      this.drives.push(d);
      o.signal.addEventListener("abort", () => resolve({ ok: false, text: "", tokens: 5, session: "s" }), { once: true });
    });
  }
}
const open = async () => { const driver = new SlowDriver(); const s = new Services(await newEgg(), { driver, settings, keys: {} } as never); return { driver, s }; };
const dayAgo = () => new Date(Date.now() - 864e5).toISOString();
const moves = (s: Services) => s.runs.requests.board(dayAgo(), true)[0]!.moves.map((m) => [m.by, m.action ?? m.status]);

describe("the task board", () => {
  it("puts work in the column of whoever has it and records each move with who made it", async () => {
    const { driver, s } = await open();
    s.chat("What day is it today?");
    await until(() => driver.drives.length === 1);
    expect(s.runs.requests.board(dayAgo())[0]).toMatchObject({ status: "working", pending: "h_first", failed: false });
    driver.drives[0]!.finish("Monday.");
    await until(() => s.runs.requests.board(dayAgo())[0]?.status === "done");
    expect(s.runs.requests.board(dayAgo())[0]!.pending).toBeNull();
    expect(moves(s)).toEqual([["owner", "asked"], ["h_first", "working"], ["h_first", "done"]]);
    // Closed before the day asked for, it is left out unless all is asked for.
    expect(s.runs.requests.board(new Date(Date.now() + 1000).toISOString())).toEqual([]);
  });

  it("marks a failed request as the owner's, and their drop as theirs", async () => {
    const { driver, s } = await open();
    s.chat("Save my birth details: York, 1 January 2000.");
    await until(() => driver.drives.length === 1);
    driver.drives[0]!.finish("", false);
    await until(() => s.runs.requests.board(dayAgo())[0]?.status === "open" && s.runs.running().length === 0);
    const task = s.runs.requests.board(dayAgo())[0]!;
    expect(task).toMatchObject({ pending: "owner", failed: true });
    expect(s.runs.requests.drop(task.id)).toBe(true);
    expect(moves(s).at(-1)).toEqual(["owner", "dropped"]);
  });
});
