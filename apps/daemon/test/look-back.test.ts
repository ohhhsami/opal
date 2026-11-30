import { describe, expect, it } from "vitest";
import type { AgentDriver, DriveOptions, DriveResult } from "../src/runs/driver.ts";
import { LOOK_REQUEST, missedNothing } from "../src/runs/look-back.ts";
import { Services } from "../src/services.ts";
import { newEgg } from "./fixture.ts";

const settings = { egg: "Test", agent: "fake" as const, ears: "local" as const, models: { voice: "", drawer: "", thinker: null, helper: null, judge: "", hear: "" }, sandbox: false };
const until = async (test: () => boolean) => { for (let i = 0; i < 2500 && !test(); i++) await new Promise((r) => setTimeout(r, 8)); expect(test()).toBe(true); };
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Every stretch lasts until the test ends it. */
class SlowDriver implements AgentDriver {
  readonly name = "slow";
  drives: { prompt: string; ended: boolean; finish: (say: string) => void }[] = [];
  async available() { return { ok: true, detail: "" }; }
  drive(o: DriveOptions): Promise<DriveResult> {
    return new Promise((resolve) => {
      const d = { prompt: o.prompt, ended: false, finish: (say: string) => resolve({ ok: true, text: say, tokens: 10, session: "s" }) };
      this.drives.push(d);
      o.signal.addEventListener("abort", () => { d.ended = true; resolve({ ok: false, text: "", tokens: 5, session: "s" }); }, { once: true });
    });
  }
}
const open = async () => {
  const driver = new SlowDriver();
  const s = new Services(await newEgg(), { driver, settings, keys: {} } as never);
  s.lookBack.after = 40;
  return { driver, s };
};
const said = (s: Services) => s.stage.snapshot().bubbles.filter((b) => b.who !== "user").map((b) => b.text);
const origin = (s: Services, id: string) => s.egg.db.get<{ origin: string }>("SELECT origin FROM runs WHERE id = ?", id)?.origin;

describe("looking back a minute after the work ends", () => {
  it("reads the conversation again, and says nothing when nothing was missed", async () => {
    const { driver, s } = await open();
    try {
      s.chat("Add a plants page, and water reminders every Sunday.");
      await until(() => driver.drives.length === 1);
      driver.drives[0]!.finish("Your plants page is ready.");
      await until(() => driver.drives.length === 2);
      const look = s.runs.running("h_first")[0]!;
      expect(look.request).toBe(LOOK_REQUEST);
      expect(origin(s, look.id)).toBe("review");
      expect(driver.drives[1]!.prompt).toContain("Look back at it before they move on");
      expect(driver.drives[1]!.prompt).toContain("User: Add a plants page, and water reminders every Sunday.");
      expect(driver.drives[1]!.prompt).toContain("You: Your plants page is ready.");
      driver.drives[1]!.finish("I checked everything. Nothing missed.");
      await until(() => !s.runs.running().length);
      await wait(120);
      expect(said(s)).toEqual(["Your plants page is ready."]);
      // Once for each time the owner spoke: the look does not set off another.
      expect(driver.drives.length).toBe(2);
      expect(s.runs.requests.pending(s.stage.thread)).toEqual([]);
    } finally { await s.stop(); }
  });

  it("says what it finished when something was missed", async () => {
    const { driver, s } = await open();
    try {
      s.chat("Add a plants page, and water reminders every Sunday.");
      await until(() => driver.drives.length === 1);
      driver.drives[0]!.finish("Your plants page is ready.");
      await until(() => driver.drives.length === 2);
      driver.drives[1]!.finish("I had missed the Sunday water reminders. They are in now.");
      await until(() => said(s).length === 3);
      expect(said(s).slice(1)).toEqual(["I had missed the Sunday water reminders.", "They are in now."]);
    } finally { await s.stop(); }
  });

  it("waits for the last of the work, and the owner speaking puts it off or stops it", async () => {
    const { driver, s } = await open();
    try {
      s.chat("Add a reading list.");
      await until(() => driver.drives.length === 1);
      driver.drives[0]!.finish("Done.");
      // The owner speaks again before the pause is over: no look yet.
      await wait(10);
      s.chat("And a page for my plants.");
      await until(() => driver.drives.length === 2);
      await wait(80);
      expect(driver.drives.length).toBe(2);
      driver.drives[1]!.finish("Done too.");
      await until(() => driver.drives.length === 3);
      expect(driver.drives[2]!.prompt).toContain("User: And a page for my plants.");
      // Words during a look stop it, and are a turn of their own.
      s.chat("Rename it to Greens.");
      await until(() => driver.drives[2]!.ended && driver.drives.length === 4);
      expect(driver.drives[3]!.prompt).toContain("Rename it to Greens.");
      expect(driver.drives[3]!.prompt).not.toContain("Look back at it");
    } finally { await s.stop(); }
  });

  it("does not look after the owner stopped the work", async () => {
    const { driver, s } = await open();
    try {
      s.chat("Import my bank statement.");
      await until(() => driver.drives.length === 1);
      await s.runs.stop("h_first", "all", true);
      await wait(120);
      expect(driver.drives.length).toBe(1);
    } finally { await s.stop(); }
  });

  it("knows a reply that found nothing", () => {
    expect(missedNothing("Nothing missed.")).toBe(true);
    expect(missedNothing("All there. Nothing missed")).toBe(true);
    expect(missedNothing("Nothing missed, except the reminders, which I added.")).toBe(false);
  });
});
