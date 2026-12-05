import { existsSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { AgentDriver, DriveOptions, DriveResult } from "../src/runs/driver.ts";
import { Services } from "../src/services.ts";
import { newEgg } from "./fixture.ts";

const settings = { egg: "Test", agent: "fake" as const, ears: "local" as const, models: { voice: "", drawer: "", thinker: null, helper: null, judge: "", hear: "" }, sandbox: false };
const settle = async (s: Services) => { for (let i = 0; i < 400 && (s.runs.running().length || i < 3); i++) await new Promise((r) => setTimeout(r, 10)); };
const until = async (test: () => boolean) => { for (let i = 0; i < 2500 && !test(); i++) await new Promise((r) => setTimeout(r, 8)); expect(test()).toBe(true); };

/** A driver whose every stretch of work lasts until the test lets it go, or it is ended. */
class SlowDriver implements AgentDriver {
  readonly name = "slow";
  drives: { prompt: string; cwd: string; finish: (say: string) => void; ended: boolean }[] = [];
  async available() { return { ok: true, detail: "" }; }
  drive(o: DriveOptions): Promise<DriveResult> {
    return new Promise((resolve) => {
      const d = { prompt: o.prompt, cwd: o.cwd, ended: false, finish: (say: string) => resolve({ ok: true, text: say, tokens: 10, session: `s${this.drives.indexOf(d)}` }) };
      this.drives.push(d);
      o.signal.addEventListener("abort", () => { d.ended = true; resolve({ ok: false, text: "", tokens: 5, session: `s${this.drives.indexOf(d)}` }); }, { once: true });
    });
  }
}

const open = async () => { const driver = new SlowDriver(); const s = new Services(await newEgg(), { driver, settings, keys: {} }); return { driver, s }; };
const branches = async (s: Services) => (await s.egg.git.run(["branch", "--list", "run/*"])).split("\n").map((l) => l.replace(/^[*+ ]+/, "").trim()).filter(Boolean);

describe("work a stopped run wrote", () => {
  it("goes on in the run that takes its place", async () => {
    const { driver, s } = await open();
    s.judge = async () => [{ type: "choice" as const, name: "busy", choice: "stop", confidence: 0.9 }];
    try {
      s.chat("Build me a recipe book.");
      await until(() => driver.drives.length === 1);
      writeFileSync(join(driver.drives[0]!.cwd, "recipe-draft.txt"), "three recipes");
      s.chat("Add a checkbox to each ingredient.");
      await until(() => driver.drives.length === 2);
      expect(driver.drives[0]!.ended).toBe(true);
      // Nothing it wrote is lost: the new run starts from it, and is told to build on it.
      expect(existsSync(join(driver.drives[1]!.cwd, "recipe-draft.txt"))).toBe(true);
      expect(driver.drives[1]!.prompt).toContain('Your working folder holds what your earlier work on "Build me a recipe book." wrote');
      const [stopped, next] = s.runs.list().sort((a, b) => a.startedAt.localeCompare(b.startedAt) || a.id.localeCompare(b.id));
      expect(await branches(s)).toEqual([`run/${next!.id}`]);
      expect(s.egg.db.meta("kept:h_first")).toBeUndefined();
      expect(stopped!.status).toBe("stopped");
      driver.drives[1]!.finish("Recipe book with checkboxes.");
      await settle(s);
    } finally { await s.stop(); }
  });

  it("is thrown away when the words cancel it", async () => {
    const { driver, s } = await open();
    try {
      s.chat("Build me a recipe book.");
      await until(() => driver.drives.length === 1);
      writeFileSync(join(driver.drives[0]!.cwd, "recipe-draft.txt"), "three recipes");
      s.chat("Cancel that, track my meals.");
      await until(() => driver.drives.length === 2);
      expect(existsSync(join(driver.drives[1]!.cwd, "recipe-draft.txt"))).toBe(false);
      expect(driver.drives[1]!.prompt).not.toContain("Your working folder holds");
      driver.drives[1]!.finish("Meals it is.");
      await settle(s);
    } finally { await s.stop(); }
  });
});

describe("an offer taken while its work is in flight", () => {
  it("is more for that work, never stops it", async () => {
    const { driver, s } = await open();
    try {
      s.chat("Build me a recipe book.");
      await until(() => driver.drives.length === 1);
      const ask = s.stage.offer("Tick off ingredients?", [{ label: "Add checkboxes", task: "Add a checkbox to each ingredient." }], "h_first", false, s.runs.front("h_first")!.id);
      expect(s.stage.answer(ask, "Add checkboxes")).toBe(true);
      await until(() => driver.drives.length === 2);
      // The same run goes on, in the same folder, with the offer's task.
      expect(s.runs.running("h_first").map((r) => r.request)).toEqual(["Build me a recipe book."]);
      expect(driver.drives[1]!.cwd).toBe(driver.drives[0]!.cwd);
      expect(driver.drives[1]!.prompt).toContain('The user: "Add a checkbox to each ingredient."');
      driver.drives[1]!.finish("Recipe book with checkboxes.");
      await settle(s);
      expect(s.runs.list().map((r) => r.status)).toEqual(["done"]);
    } finally { await s.stop(); }
  });
});
