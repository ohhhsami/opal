import { describe, expect, it } from "vitest";
import type { AgentDriver, DriveOptions, DriveResult } from "../src/runs/driver.ts";
import { byWords, whileBusy } from "../src/runs/busy.ts";
import { Services } from "../src/services.ts";
import { newEgg } from "./fixture.ts";

const settings = { egg: "Test", agent: "fake" as const, ears: "local" as const, models: { voice: "", drawer: "", thinker: null, helper: null, judge: "", hear: "" }, sandbox: false };
const settle = async (s: Services) => { for (let i = 0; i < 400 && (s.runs.running().length || i < 3); i++) await new Promise((r) => setTimeout(r, 10)); };
const until = async (test: () => boolean) => { for (let i = 0; i < 2500 && !test(); i++) await new Promise((r) => setTimeout(r, 8)); expect(test()).toBe(true); };

/** A driver whose every stretch of work lasts until the test lets it go, or it is ended. */
class SlowDriver implements AgentDriver {
  readonly name = "slow";
  drives: { prompt: string; cwd: string; resume: string | null; tools: DriveOptions["tools"]; finish: (say: string) => void; ended: boolean }[] = [];
  async available() { return { ok: true, detail: "" }; }
  drive(o: DriveOptions): Promise<DriveResult> {
    return new Promise((resolve) => {
      const d = { prompt: o.prompt, cwd: o.cwd, resume: o.resume ?? null, tools: o.tools, ended: false, finish: (say: string) => resolve({ ok: true, text: say, tokens: 10, session: `s${this.drives.indexOf(d)}` }) };
      this.drives.push(d);
      o.signal.addEventListener("abort", () => { d.ended = true; resolve({ ok: false, text: "", tokens: 5, session: `s${this.drives.indexOf(d)}` }); }, { once: true });
    });
  }
}

const open = async () => { const driver = new SlowDriver(); const s = new Services(await newEgg(), { driver, settings, keys: {} }); return { driver, s }; };
const said = (s: Services) => s.stage.snapshot().bubbles.map((b) => b.text);

describe("a turn that arrives while the hatchling is working", () => {
  it("runs beside the work when it is something else", async () => {
    const { driver, s } = await open();
    s.chat("Build me a way to track my sleep.");
    await until(() => driver.drives.length === 1);
    s.chat("What is the weather like in Lisbon?");
    await until(() => driver.drives.length === 2);
    expect(driver.drives[0]!.ended).toBe(false);
    expect(s.runs.running("h_first").map((r) => r.request)).toEqual(["Build me a way to track my sleep.", "What is the weather like in Lisbon?"]);
    // The second has a folder and a memory of its own, and is told what the first is doing.
    expect(driver.drives[1]!.cwd).not.toBe(driver.drives[0]!.cwd);
    expect(driver.drives[1]!.resume).toBeNull();
    expect(driver.drives[1]!.prompt).toContain('in a run of its own: "Build me a way to track my sleep."');
    driver.drives[1]!.finish("Sunny.");
    await until(() => s.runs.running("h_first").length === 1);
    driver.drives[0]!.finish("Sleep is tracked.");
    await settle(s);
    expect(said(s)).toEqual(["Build me a way to track my sleep.", "What is the weather like in Lisbon?", "Sunny.", "Sleep is tracked."]);
    expect(s.egg.db.all("SELECT key FROM meta WHERE key LIKE '%beside:%'")).toEqual([]);
  });

  it("ends the work when the turn takes it back", async () => {
    const { driver, s } = await open();
    s.chat("Build me a way to track my sleep.");
    await until(() => driver.drives.length === 1);
    s.chat("No, track my meals instead.");
    await until(() => driver.drives.length === 2);
    expect(driver.drives[0]!.ended).toBe(true);
    expect(s.runs.running("h_first").map((r) => r.request)).toEqual(["No, track my meals instead."]);
    expect(driver.drives[1]!.cwd).toBe(driver.drives[0]!.cwd);
    driver.drives[1]!.finish("Meals it is.");
    await settle(s);
    expect(s.runs.list().map((r) => r.status).sort()).toEqual(["done", "stopped"]);
  });

  it("puts the work down, does the turn first, and picks the work up again", async () => {
    const { driver, s } = await open();
    s.chat("Build me a way to track my sleep.");
    await until(() => driver.drives.length === 1);
    s.chat("Hold on, first add a note that I called the bank.");
    await until(() => driver.drives.length === 2);
    expect(driver.drives[0]!.ended).toBe(true);
    await until(() => s.runs.front("h_first")?.status === "paused");
    expect(s.runs.putDown("h_first")).toBe(true);
    expect(driver.drives[1]!.prompt).toContain("It is put down until this turn is done");
    // A third turn meanwhile has nothing in flight to end: it runs beside.
    s.chat("No, wait.");
    await until(() => driver.drives.length === 3);
    expect(driver.drives[1]!.ended).toBe(false);
    driver.drives[2]!.finish("Waiting.");
    driver.drives[1]!.finish("Noted the call.");
    await until(() => driver.drives.length === 4);
    // The first run goes on in its own folder, with its own memory, told what happened meanwhile.
    expect(driver.drives[3]!.cwd).toBe(driver.drives[0]!.cwd);
    expect(driver.drives[3]!.resume).toBe("s0");
    expect(driver.drives[3]!.prompt).toContain('ended with: "Noted the call."');
    expect(s.runs.front("h_first")?.status).toBe("running");
    driver.drives[3]!.finish("Sleep is tracked.");
    await settle(s);
    expect(s.runs.list().map((r) => r.status)).toEqual(["done", "done", "done"]);
    expect(said(s).at(-1)).toBe("Sleep is tracked.");
  });

  it("stops everything when asked to stop", async () => {
    const { driver, s } = await open();
    s.chat("Build me a way to track my sleep.");
    await until(() => driver.drives.length === 1);
    s.chat("Hold on, first add a note.");
    await until(() => s.runs.front("h_first")?.status === "paused");
    expect(await s.runs.stop("h_first")).toBe(true);
    expect(s.runs.running()).toEqual([]);
    expect(s.runs.list().map((r) => r.status)).toEqual(["stopped", "stopped"]);
  });

  it("keeps one run's question when another run ends", async () => {
    const { driver, s } = await open();
    s.chat("Build me a way to track my sleep.");
    await until(() => driver.drives.length === 1);
    const front = s.runs.front("h_first")!;
    let answer: string | null = null;
    void s.stage.ask("Nights or naps?", ["Nights", "Naps"], "h_first", undefined, front.id).then((x) => { answer = x; });
    s.chat("What is the weather like?");
    await until(() => driver.drives.length === 2);
    driver.drives[1]!.finish("Sunny.");
    await until(() => s.runs.running("h_first").length === 1);
    expect(answer).toBeNull();
    expect(s.stage.snapshot().cards.some((c) => c.kind === "choice")).toBe(true);
    driver.drives[0]!.finish("Done.");
    await settle(s);
  });

  it("makes a hatchling's routine wait while any of its runs is in flight", async () => {
    const { driver, s } = await open();
    s.chat("Build me a way to track my sleep.");
    await until(() => driver.drives.length === 1);
    expect(await s.runs.start({ hatchling: "h_first", request: "Tidy", origin: "schedule" })).toBeNull();
    driver.drives[0]!.finish("Done.");
    await settle(s);
  });
});

describe("one turn asking for several things", () => {
  const beside = (d: SlowDriver["drives"][number], task: string) => d.tools.find((t) => t.name === "beside")!.handler({ task });
  const WHOLE = "Build me a sleep tracker, a reading list and a page for my plants.";

  it("hands each separate part to a run of its own, all at the same time", async () => {
    const { driver, s } = await open();
    s.chat(WHOLE);
    await until(() => driver.drives.length === 1);
    expect(await beside(driver.drives[0]!, "Build me a reading list.")).toContain("Started beside");
    expect(await beside(driver.drives[0]!, "Build me a page for my plants.")).toContain("Started beside");
    await until(() => driver.drives.length === 3);
    expect(s.runs.running("h_first").map((r) => r.request)).toEqual([WHOLE, "Build me a reading list.", "Build me a page for my plants."]);
    // Each part has its own folder and memory, and knows the rest is done elsewhere.
    expect(new Set(driver.drives.map((d) => d.cwd)).size).toBe(3);
    expect(driver.drives[1]!.resume).toBeNull();
    expect(driver.drives[1]!.prompt).toContain(`several separate things at once: "${WHOLE}"`);
    // A part does not split again.
    expect(driver.drives[1]!.tools.some((t) => t.name === "beside")).toBe(false);
    // No place is left: the hatchling does a fourth part itself.
    expect(await beside(driver.drives[0]!, "And a budget.")).toContain("No place free");
    expect(driver.drives.length).toBe(3);
    driver.drives[2]!.finish("Plants page is up.");
    driver.drives[1]!.finish("Reading list is up.");
    driver.drives[0]!.finish("Sleep tracker is up.");
    await settle(s);
    expect(said(s).slice(1).sort()).toEqual(["Plants page is up.", "Reading list is up.", "Sleep tracker is up."]);
    expect(s.runs.list().map((r) => r.status)).toEqual(["done", "done", "done"]);
  });

  it("is only for what the owner asked in words", async () => {
    const { driver, s } = await open();
    void s.runs.start({ hatchling: "h_first", request: "Tidy", origin: "schedule" });
    await until(() => driver.drives.length === 1);
    expect(driver.drives[0]!.tools.some((t) => t.name === "beside")).toBe(false);
    driver.drives[0]!.finish("Done.");
    await settle(s);
  });
});

describe("the decision", () => {
  const run = (status = "running") => ({ id: "r", hatchling: "h_first", request: "Build a sleep tracker", status, startedAt: "", tokens: 0 }) as never;
  it("reads the words when there is no judge", async () => {
    expect(byWords("Stop.")).toBe("stop");
    expect(byWords("Actually make it weekly")).toBe("stop");
    expect(byWords("Quickly, what day is it?")).toBe("pause");
    expect(byWords("And remind me to call mum")).toBe("beside");
    expect(await whileBusy(async () => null, run(), "And remind me to call mum", false)).toBe("beside");
  });
  it("takes words spoken over a reply as steering", async () => {
    expect(await whileBusy(async () => null, run(), "Make the page blue", true)).toBe("stop");
    expect(await whileBusy(async () => null, run(), "Hold on, first tell me the time", true)).toBe("pause");
  });
  it("gives a run that asked a question its answer", async () => {
    expect(await whileBusy(async () => [{ type: "choice", name: "busy", choice: "beside", confidence: 1 }], run("waiting"), "Nights", false)).toBe("stop");
  });
  it("follows a judge that is sure, and the words when it is not", async () => {
    expect(await whileBusy(async () => [{ type: "choice", name: "busy", choice: "pause", confidence: 0.9 }], run(), "And remind me to call mum", false)).toBe("pause");
    expect(await whileBusy(async () => [{ type: "choice", name: "busy", choice: "stop", confidence: 0.3 }], run(), "And remind me to call mum", false)).toBe("beside");
  });
});
