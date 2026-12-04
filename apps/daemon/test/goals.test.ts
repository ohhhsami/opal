import { describe, expect, it } from "vitest";
import type { AgentDriver, DriveOptions, DriveResult, EggTool } from "../src/runs/driver.ts";
import { goalInWords, goalNote, stuck, waitBefore } from "../src/runs/goals.ts";
import { Services } from "../src/services.ts";
import { newEgg } from "./fixture.ts";

const settings = { egg: "Test", agent: "fake" as const, ears: "local" as const, models: { voice: "", drawer: "", thinker: null, helper: null, judge: "", hear: "" }, sandbox: false };
const until = async (test: () => boolean) => { for (let i = 0; i < 2500 && !test(); i++) await new Promise((r) => setTimeout(r, 8)); expect(test()).toBe(true); };

/** Every stretch lasts until the test ends it, and may call an Egg tool first. */
class SlowDriver implements AgentDriver {
  readonly name = "slow";
  drives: { prompt: string; tools: EggTool[]; finish: (say: string, ok?: boolean) => void }[] = [];
  async available() { return { ok: true, detail: "" }; }
  drive(o: DriveOptions): Promise<DriveResult> {
    return new Promise((resolve) => {
      const d = { prompt: o.prompt, tools: o.tools, finish: (say: string, ok = true) => resolve({ ok, text: say, tokens: 10, session: "s", ...(ok ? {} : { error: "broke" }) }) };
      this.drives.push(d);
      o.signal.addEventListener("abort", () => resolve({ ok: false, text: "", tokens: 5, session: "s" }), { once: true });
    });
  }
}
const open = async () => {
  const driver = new SlowDriver();
  const s = new Services(await newEgg(), { driver, settings, keys: {} } as never);
  s.runs.requests.paceGoal = () => 5;
  return { driver, s };
};
const said = (judge: "done" | "none" | "part") => async (_state: unknown, qs: { name?: string }[]) => (qs[0]?.name === "left" ? [{ type: "choice", name: "left", choice: judge, confidence: 0.9 }] : null);
const first = (s: Services) => s.egg.db.get<{ id: string; text: string; status: string; note: string | null; goal: number }>("SELECT id, text, status, note, goal FROM requests ORDER BY at, rowid LIMIT 1")!;

describe("a goal, kept at until it is reached", () => {
  it("tries again by itself, another way, told every try before, until it is reached", async () => {
    const { driver, s } = await open();
    s.judge = said("none") as never;
    s.chat("Find the opening hours of the bakery on Rue Oberkampf.", "h_first", undefined, undefined, [], true);
    await until(() => driver.drives.length === 1);
    expect(first(s)).toMatchObject({ status: "working", goal: 1 });
    expect(driver.drives[0]!.prompt).toContain("This is a goal the user set");
    expect(driver.drives[0]!.tools.some((t) => t.name === "alternatives")).toBe(true);
    driver.drives[0]!.finish("I could not find their website.");
    await until(() => driver.drives.length === 2);
    expect(driver.drives[1]!.prompt).toContain("This is try 2.");
    expect(driver.drives[1]!.prompt).toContain('Try 1: could not find a way, saying: "I could not find their website."');
    driver.drives[1]!.finish("", false);
    await until(() => driver.drives.length === 3);
    expect(driver.drives[2]!.prompt).toContain("Try 2: failed");
    s.judge = said("done") as never;
    driver.drives[2]!.finish("Open 7 to 19, closed Mondays.");
    await until(() => first(s).status === "done");
    await new Promise((r) => setTimeout(r, 60));
    expect(driver.drives.length).toBe(3);
  });

  it("a reply that could not leaves a plain request open, and Keep at it makes it a goal with rewritten words", async () => {
    const { driver, s } = await open();
    s.judge = said("none") as never;
    s.chat("Import my bank statement from the PDF.");
    await until(() => driver.drives.length === 1);
    expect(driver.drives[0]!.tools.some((t) => t.name === "alternatives")).toBe(false);
    driver.drives[0]!.finish("I couldn't read that PDF.");
    await until(() => first(s).status === "open" && s.runs.running().length === 0);
    expect(first(s)).toMatchObject({ note: "Could not find a way", goal: 0 });
    await new Promise((r) => setTimeout(r, 40));
    expect(driver.drives.length).toBe(1);
    expect(s.keepAt(first(s).id, "Import my bank statement, from the PDF or the CSV.")).toBe(true);
    await until(() => driver.drives.length === 2);
    expect(first(s)).toMatchObject({ goal: 1, status: "working", text: "Import my bank statement, from the PDF or the CSV." });
    expect(driver.drives[1]!.prompt).toContain('changed the goal. It was: "Import my bank statement from the PDF."');
  });

  it.each(["Book Bistro B tonight", "Find a table within walking distance tonight"])("waits for a suggested or typed replacement goal: %s", async (replacement) => {
    const { driver, s } = await open();
    s.chat("Book a table at Bistro A tonight.", "h_first", undefined, undefined, [], true);
    await until(() => driver.drives.length === 1);
    const tool = driver.drives[0]!.tools.find((t) => t.name === "alternatives")!;
    expect(await tool.handler({ options: ["Book Bistro A for tomorrow", "Book Bistro B tonight", "Join Bistro A's waiting list"] })).toContain("Kept");
    driver.drives[0]!.finish("Bistro A is full tonight.");
    await until(() => first(s).status === "waiting");
    const r = s.runs.requests.get(first(s).id)!;
    expect(r).toMatchObject({ note: "Pick another way", goal: true, options: ["Book Bistro A for tomorrow", "Book Bistro B tonight", "Join Bistro A's waiting list"] });
    await new Promise((r) => setTimeout(r, 40));
    expect(driver.drives.length).toBe(1);
    expect(s.keepAt(r.id, replacement)).toBe(true);
    await until(() => driver.drives.length === 2);
    expect(s.runs.requests.get(r.id)).toMatchObject({ text: replacement, options: [] });
    expect(driver.drives[1]!.prompt).toContain(replacement);
    expect(driver.drives[1]!.prompt).toContain('It was: "Book a table at Bistro A tonight."');
  });

  it("stops after the same result three times running, until the owner keeps at it again", async () => {
    const { driver, s } = await open();
    s.chat("Connect my bank.", "h_first", undefined, undefined, [], true);
    for (let i = 0; i < 3; i++) { await until(() => driver.drives.length === i + 1); driver.drives[i]!.finish("", false); }
    await until(() => first(s).note === "Same result three times");
    await new Promise((r) => setTimeout(r, 40));
    expect(driver.drives.length).toBe(3);
    expect(s.runs.requests.drop(first(s).id)).toBe(true);
  });

  it("resumes both goals and ordinary work after shutdown", async () => {
    const { driver, s } = await open();
    s.chat("Connect my bank.", "h_first", undefined, undefined, [], true);
    await until(() => driver.drives.length === 1);
    s.chat("Please put my reading notes into one tidy list by author.");
    await until(() => driver.drives.length === 2);
    // A restart stops everything without the owner asking.
    await s.stop();
    const next = new Services(s.egg, { driver, settings, keys: {} });
    next.resumeInterrupted();
    next.resumeInterrupted();
    await until(() => driver.drives.length === 3);
    expect(driver.drives[2]!.prompt).toContain("This is a goal the user set");
    driver.drives[2]!.finish("Done.");
    await until(() => next.runs.running().length === 0);
    next.egg.db.setMeta("growth:reviewed", String(Date.now()));
    await next.scheduler.tick();
    await until(() => driver.drives.length === 4);
    expect(driver.drives[3]!.prompt).toContain("Please put my reading notes into one tidy list by author.");
    driver.drives[3]!.finish("Done.");
    await until(() => next.runs.running().length === 0);
    expect(next.egg.db.all("SELECT status, goal FROM requests ORDER BY at, rowid")).toEqual([{ status: "done", goal: 1 }, { status: "done", goal: 0 }]);
  });

  it("waits for the owner after three actual interruptions", async () => {
    const opened = await open();
    let s = opened.s;
    const driver = opened.driver;
    s.chat("Connect my bank.", "h_first", undefined, undefined, [], true);
    for (let n = 1; n <= 3; n++) {
      await until(() => driver.drives.length === n);
      await s.stop();
      s = new Services(s.egg, { driver, settings, keys: {} });
      s.resumeInterrupted();
      s.resumeInterrupted();
    }
    expect(driver.drives).toHaveLength(3);
    expect(first(s)).toMatchObject({ status: "open", note: "Same result three times" });
  });

  it("asked something, it waits with its question, and the answer is kept for every try after", async () => {
    const { driver, s } = await open();
    s.judge = (async (_state: unknown, qs: { name?: string }[]) => (qs[0]?.name === "left" ? [{ type: "choice", name: "left", choice: "you", confidence: 0.9 }] : null)) as never;
    s.chat("Open my coffee shop online.", "h_first", undefined, undefined, [], true);
    await until(() => driver.drives.length === 1);
    expect(driver.drives[0]!.prompt).toContain("The goal is the user's yes");
    driver.drives[0]!.finish("Shall I take card payments, or cash on pickup only?");
    await until(() => first(s).status === "waiting");
    await new Promise((r) => setTimeout(r, 40));
    expect(driver.drives.length).toBe(1);
    const r = s.runs.requests.get(first(s).id)!;
    expect(r).toMatchObject({ note: "Waiting for you", said: "Shall I take card payments, or cash on pickup only?" });
    s.judge = said("none") as never;
    expect(s.answer(r.id, "Cash on pickup only.")).toBe(true);
    await until(() => driver.drives.length === 2);
    expect(driver.drives[1]!.prompt).toContain('the user answered what you asked: "Cash on pickup only."');
    expect(s.stage.snapshot().bubbles.some((b) => b.who === "user" && b.text === "Cash on pickup only.")).toBe(true);
    driver.drives[1]!.finish("No payment page could be made yet.");
    await until(() => driver.drives.length === 3);
    expect(driver.drives[2]!.prompt).toContain('the user answered what you asked: "Cash on pickup only."');
  });

  it("is dropped, not tried again, when the owner stops it", async () => {
    const { driver, s } = await open();
    s.chat("Connect my bank.", "h_first", undefined, undefined, [], true);
    await until(() => driver.drives.length === 1);
    await s.runs.stop("h_first", "all", true);
    await until(() => first(s).status === "dropped");
    await new Promise((r) => setTimeout(r, 40));
    expect(driver.drives.length).toBe(1);
  });
});

describe("goal pacing", () => {
  it("waits longer after each outright failure, up to a minute, and counts only since the owner last asked", () => {
    const f = { end: "failed", said: "" };
    expect(waitBefore([])).toBe(1500);
    expect(waitBefore([f, f, f])).toBe(8000);
    expect(waitBefore(Array(12).fill(f))).toBe(60_000);
    expect(stuck([f, f, f])).toBe(true);
    expect(stuck([f, f, { end: "owner", said: "", owner: true }, f])).toBe(false);
    expect(goalNote([f, { end: "owner", said: "", owner: true }])).toContain("This is try 2.");
  });
});

describe("a goal set by its words", () => {
  it("takes /goal off the start, and hears a goal said in so many words", () => {
    expect(goalInWords("/goal ship the bakery page")).toEqual({ goal: true, text: "ship the bakery page" });
    for (const said of ["My goal is a weekly meal plan.", "Make it a goal: find a flat under 1200.", "Keep at it until the import works.", "Don't stop until you find their hours.", "Goal: book the dentist."]) expect(goalInWords(said)).toEqual({ goal: true, text: said });
    for (const said of ["What is the goal of this page?", "Stop", "Track my goals for the week", "/goals"]) expect(goalInWords(said).goal).toBe(false);
  });
  it("makes a typed /goal turn a goal, without the slash", async () => {
    const { driver, s } = await open();
    s.judge = said("done") as never;
    s.chat("/goal Find the opening hours of the bakery.");
    await until(() => driver.drives.length === 1);
    expect(first(s)).toMatchObject({ goal: 1, text: "Find the opening hours of the bakery." });
    driver.drives[0]!.finish("Found them.");
  });
});
