import type { Run } from "@egg/schema";
import { describe, expect, it } from "vitest";
import type { AgentDriver, DriveOptions, DriveResult } from "../src/runs/driver.ts";
import { byWords, whileBusy } from "../src/runs/busy.ts";
import { Egg } from "../src/egg.ts";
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
  it("leaves an old mixed memory shut and reads the thread instead", async () => {
    const egg = await newEgg();
    const before = new Services(egg, { settings, keys: {}, driver: new SlowDriver() });
    const thread = before.stage.thread;
    before.stage.bubble("user", "Our cat's name is Clover.");
    before.stage.bubble("hatchling", "I'll remember Clover.");
    egg.db.run("INSERT INTO runs(id,hatchling,request,started_at,status,origin,session) VALUES('old','h_first','Look back',?,'done','review','mixed-memory')", new Date().toISOString());
    before.stage.bubble("hatchling", "Review the outstanding invoices.", { run: "old" });
    egg.db.setMeta(`session:h_first:${thread}`, "mixed-memory");
    egg.db.exec("UPDATE stage SET json = json_remove(json, '$.source') WHERE kind = 'bubble'");
    egg.db.exec("ALTER TABLE runs DROP COLUMN source");
    await before.stop();
    await egg.close();

    const reopened = await Egg.open(egg.dir);
    const driver = new SlowDriver();
    const s = new Services(reopened, { settings, keys: {}, driver });
    try {
      expect(s.stage.history(thread).map(b => b.source)).toEqual(["chat", "chat", "review"]);
      await s.turn("What was our cat called?");
      await until(() => driver.drives.length === 1);
      expect(driver.drives[0]!.resume).toBeNull();
      expect(driver.drives[0]!.prompt).toContain("User: Our cat's name is Clover.");
      // The thread is what the user reads, so the review's line is in it, marked as a review and not as talk.
      expect(driver.drives[0]!.prompt).toContain("You, review: Review the outstanding invoices.");
      driver.drives[0]!.finish("Clover.");
      await settle(s);
    } finally { await s.stop(); await reopened.close(); }
  });

  it("keeps a review and an approval out of the human turn while both finish", async () => {
    const { driver, s } = await open();
    try {
      s.chat("My cat is called Clover.");
      await until(() => driver.drives.length === 1);
      driver.drives[0]!.finish("Clover is a lovely name.");
      await settle(s);
      const review = s.runs.start({ hatchling: "h_first", origin: "review", request: "Review last week's invoices." });
      await until(() => driver.drives.length === 2);
      expect(driver.drives[1]!.resume).toBeNull();
      await s.turn("What is her name?");
      await until(() => driver.drives.length === 3);
      expect(driver.drives[2]!.resume).toBe("s0");
      expect(driver.drives[2]!.prompt).not.toContain("invoices");
      const approval = s.stage.offer("Update invoices?", [{ label: "Update", task: "Update the invoices" }], "h_first");
      s.stage.answer(approval, "Update");
      await until(() => driver.drives.length === 4);
      expect(driver.drives[2]!.ended).toBe(false);
      expect(driver.drives[3]!.resume).toBeNull();
      driver.drives[1]!.finish("Review finished.");
      await review;
      driver.drives[3]!.finish("Invoices updated.");
      await until(() => s.runs.running().length === 1);
      expect(s.stage.snapshot().bubbles.slice(-3).map(b => b.source)).toEqual(["approval", "review", "approval"]);
      expect(s.stage.dialogue(s.stage.thread, 1, "hatchling")[0]?.text).toBe("Clover is a lovely name.");
      driver.drives[2]!.finish("Clover.");
      await settle(s);
      expect(s.stage.dialogue(s.stage.thread, 2).map(b => b.text)).toEqual(["What is her name?", "Clover."]);
    } finally { await s.stop(); }
  });

  it("starts preparing a chat run while its effort judge is still pending", async () => {
    const { driver, s } = await open();
    const pending = Promise.withResolvers<null>();
    s.judge = () => pending.promise;
    try {
      const placed = s.turn("What day is it?");
      expect(s.runs.front("h_first")?.request).toBe("What day is it?");
      await placed;
      await until(() => driver.drives.length === 1);
      driver.drives[0]!.finish("Monday.");
      await settle(s);
    } finally { pending.resolve(null); await s.stop(); }
  });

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
    expect(s.stage.snapshot().bubbles.at(-1)?.source).toBe("task");
    expect(said(s)).toEqual(["Build me a way to track my sleep.", "What is the weather like in Lisbon?", "Sunny.", "Completion unconfirmed"]);
    expect(s.egg.db.all("SELECT key FROM meta WHERE key LIKE '%beside:%'")).toEqual([]);
  });

  it("steers the work when the words are more for it", async () => {
    const { driver, s } = await open();
    s.chat("Build me a way to track my sleep.");
    await until(() => driver.drives.length === 1);
    s.chat("No, track naps too.");
    await until(() => driver.drives.length === 2);
    // The same run goes on, in the same folder and memory, with the words.
    expect(driver.drives[0]!.ended).toBe(true);
    expect(s.runs.running("h_first").map((r) => r.request)).toEqual(["Build me a way to track my sleep."]);
    expect(driver.drives[1]!.cwd).toBe(driver.drives[0]!.cwd);
    expect(driver.drives[1]!.resume).toBe("s0");
    expect(driver.drives[1]!.prompt).toContain('The user: "No, track naps too."');
    // A piece of a thought, spoken a moment later, goes to the same work.
    s.chat("and weekends.");
    await until(() => driver.drives.length === 3);
    expect(driver.drives[2]!.prompt).toContain('The user: "and weekends."');
    driver.drives[2]!.finish("Sleep and naps, weekends too.");
    await settle(s);
    expect(s.runs.list().map((r) => r.status)).toEqual(["done"]);
    expect(s.stage.snapshot().bubbles.at(-1)?.source).toBe("chat");
    expect(said(s)).toEqual(["Build me a way to track my sleep.", "No, track naps too.", "and weekends.", "Completion unconfirmed"]);
  });

  it("ends the work when the turn cancels it", async () => {
    const { driver, s } = await open();
    s.chat("Build me a way to track my sleep.");
    await until(() => driver.drives.length === 1);
    s.chat("Cancel that, track my meals.");
    await until(() => driver.drives.length === 2);
    expect(driver.drives[0]!.ended).toBe(true);
    expect(s.runs.running("h_first").map((r) => r.request)).toEqual(["Cancel that, track my meals."]);
    expect(driver.drives[1]!.cwd).toBe(driver.drives[0]!.cwd);
    // It is told the work it ended was not finished.
    expect(driver.drives[1]!.prompt).toContain('These words stopped your work on "Build me a way to track my sleep." before it was finished.');
    driver.drives[1]!.finish("Meals it is.");
    await settle(s);
    expect(s.runs.list().map((r) => r.status).sort()).toEqual(["done", "stopped"]);
  });

  it("keeps what the stopped work asked for when the words do not cancel it", async () => {
    const { driver, s } = await open();
    s.judge = async () => [{ type: "choice" as const, name: "busy", choice: "stop", confidence: 0.9 }];
    s.chat("Research coffee bean suppliers for my shop.");
    await until(() => driver.drives.length === 1);
    s.chat("And a clear nutrition breakdown with a gym routine.");
    await until(() => driver.drives.length === 2);
    expect(driver.drives[0]!.ended).toBe(true);
    expect(driver.drives[1]!.prompt).toContain('Your work on "Research coffee bean suppliers for my shop." was not finished when these words came');
    expect(driver.drives[1]!.prompt).toContain("It is still to do unless they cancel it");
    driver.drives[1]!.finish("Both under way.");
    await settle(s);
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
    // A third turn meanwhile has nothing in flight to end: something new runs beside.
    s.chat("Hold on, what is the weather in Lisbon?");
    await until(() => driver.drives.length === 3);
    expect(driver.drives[1]!.ended).toBe(false);
    driver.drives[2]!.finish("Sunny.");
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
    expect(said(s).at(-1)).toBe("Completion unconfirmed");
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
    // There is no cap: a fourth part runs at once too.
    expect(await beside(driver.drives[0]!, "And a budget.")).toContain("Started beside");
    await until(() => driver.drives.length === 4);
    driver.drives[3]!.finish("Budget is up.");
    await until(() => s.runs.running("h_first").length === 3);
    driver.drives[2]!.finish("Plants page is up.");
    driver.drives[1]!.finish("Reading list is up.");
    driver.drives[0]!.finish("Sleep tracker is up.");
    await settle(s);
    // The driver reported three builds without saving them. Each request keeps its own report for inspection.
    expect(said(s).slice(1).sort()).toEqual(["Budget is up.", "Completion unconfirmed", "Completion unconfirmed", "Completion unconfirmed"]);
    expect(s.egg.db.all<{said:string}>("SELECT said FROM requests WHERE status='open' ORDER BY said").map(r => r.said))
      .toEqual(["Plants page is up.", "Reading list is up.", "Sleep tracker is up."]);
    expect(s.runs.list().map((r) => r.status)).toEqual(["done", "done", "done", "done"]);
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
  const run = (status: Run["status"] = "running", id = "r", request = "Build a sleep tracker"): Run => ({ id, hatchling: "h_first", request, status, startedAt: "", tokens: 0 });
  const judge = (choice: string, confidence = 0.9) => async () => [{ type: "choice" as const, name: "busy", choice, confidence }];
  it("reads the words when there is no judge", async () => {
    expect(byWords("Stop.")).toBe("stop");
    expect(byWords("Never mind, track meals")).toBe("stop");
    expect(byWords("Actually make it weekly")).toBe("steer");
    expect(byWords("difficulties are highest.")).toBe("steer");
    expect(byWords("Quickly, what day is it?")).toBe("pause");
    expect(byWords("And remind me to call mum")).toBe("beside");
    expect(await whileBusy(async () => null, [run()], "And remind me to call mum", false)).toEqual({ how: "beside" });
  });
  it("takes words spoken over a reply as more for the work", async () => {
    expect(await whileBusy(async () => null, [run()], "Make the page blue", true)).toEqual({ how: "steer", run: "r" });
    // A long turn about something else, spoken over a reply, never takes the work's place.
    expect(byWords("All the nutrition, the proteins, the carbohydrates and the sugar, and connect it to my gym schedule", true)).toBe("beside");
    expect(await whileBusy(async () => null, [run()], "Hold on, first tell me the time", true)).toEqual({ how: "pause" });
  });
  it("gives a run that asked a question its answer", async () => {
    expect(await whileBusy(judge("beside", 1), [{ ...run("waiting"), asking: { question: "Nights or days?", options: ["Nights", "Days"] } }], "Nights", false)).toEqual({ how: "steer", run: "r" });
    expect(await whileBusy(async () => null, [run("waiting")], "How are you?", false)).toEqual({ how: "beside" });
  });
  it("lets the judge pick which work the words are for", async () => {
    const work = [run("running", "a", "Research coffee suppliers"), run("running", "b", "Build a workout routine")];
    let asked = "";
    const seen = async (state: string) => { asked = state; return [{ type: "choice" as const, name: "busy", choice: "steer_2", confidence: 0.8 }]; };
    expect(await whileBusy(seen, work, "Make it three days a week", false, "Here is a two-day plan.")).toEqual({ how: "steer", run: "b" });
    expect(asked).toContain("2. Build a workout routine");
    expect(asked).toContain("Here is a two-day plan.");
    expect(await whileBusy(judge("steer_9"), work, "Make it three days a week", false)).toEqual({ how: "beside" });
  });
  it("follows a judge that is sure, and the words when it is not", async () => {
    expect(await whileBusy(judge("pause"), [run()], "And remind me to call mum", false)).toEqual({ how: "pause" });
    expect(await whileBusy(judge("stop", 0.3), [run()], "And remind me to call mum", false)).toEqual({ how: "beside" });
  });
});

describe("what runs beside leave behind", () => {
  it("tells the hatchling's own memory what a run beside did", async () => {
    const { driver, s } = await open();
    s.chat("Build me a way to track my sleep.");
    await until(() => driver.drives.length === 1);
    s.chat("Plan a coffee shop website with online orders.");
    await until(() => driver.drives.length === 2);
    driver.drives[1]!.finish("Here is the coffee shop plan. Build it?");
    await until(() => s.runs.running("h_first").length === 1);
    driver.drives[0]!.finish("Sleep is tracked.");
    await settle(s);
    s.chat("Build it.");
    await until(() => driver.drives.length === 3);
    expect(driver.drives[2]!.resume).toBe("s0");
    expect(driver.drives[2]!.prompt).toContain('Asked: "Plan a coffee shop website with online orders."');
    expect(driver.drives[2]!.prompt).toContain("Here is the coffee shop plan. Build it?");
    driver.drives[2]!.finish("Built.");
    await settle(s);
    // Told once.
    expect(s.egg.db.all("SELECT key FROM meta WHERE key LIKE 'meanwhile:%'")).toEqual([]);
  });

  it("keeps work beside as a named topic with a memory that lasts, and picks it up again", async () => {
    const { driver, s } = await open();
    s.chat("Build me a way to track my sleep.");
    await until(() => driver.drives.length === 1);
    s.chat("Please plan a coffee shop website with online orders.");
    await until(() => driver.drives.length === 2);
    // The page is told both, by name.
    const both = s.runs.workNow()["h_first"]!;
    expect(both.map((w) => [w.title, w.beside])).toEqual([["Track my sleep", false], ["Coffee shop website", true]]);
    // Work in flight is not yet something to come back to.
    expect(s.runs.topics.recent(s.stage.thread, "h_first", s.runs.busyTopics("h_first"))).toEqual([]);
    driver.drives[1]!.finish("Here is the coffee shop plan. Build it?");
    await until(() => s.runs.running("h_first").length === 1);
    // Its reply says which work it came from.
    expect(s.stage.snapshot().bubbles.slice(-2).map((b) => [b.text, b.topic])).toEqual([["Here is the coffee shop plan.", "Coffee shop website"], ["Build it?", "Coffee shop website"]]);
    const [topic] = s.runs.topics.recent(s.stage.thread, "h_first", new Set());
    expect(topic).toMatchObject({ title: "Coffee shop website", said: "Here is the coffee shop plan. Build it?", status: "done" });
    expect(s.egg.db.meta(`session:h_first:${topic!.memory}`)).toBe("s1");
    driver.drives[0]!.finish("Sleep is tracked.");
    await settle(s);
    // Later words about it go back to it, in its own memory.
    s.judge = async () => [{ type: "choice", name: "busy", choice: "back_a", confidence: 0.9 }];
    s.chat("Build it.");
    await until(() => driver.drives.length === 3);
    expect(driver.drives[2]!.resume).toBe("s1");
    expect(driver.drives[2]!.prompt).toContain("The user comes back to this work.");
    expect(s.runs.workNow()["h_first"]!.map((w) => w.title)).toEqual(["Coffee shop website"]);
    driver.drives[2]!.finish("Coffee shop is built.");
    await settle(s);
    expect(s.stage.snapshot().bubbles.at(-1)).toMatchObject({ text: "Coffee shop is built.", topic: "Coffee shop website" });
  });

  it("stops one piece of work alone, and tells what each has done so far", async () => {
    const { driver, s } = await open();
    s.chat("Build me a way to track my sleep.");
    await until(() => driver.drives.length === 1);
    s.chat("Please plan a coffee shop website with online orders.");
    await until(() => driver.drives.length === 2);
    const [own, coffee] = s.runs.running("h_first");
    expect(await s.runs.stopRun(coffee!.id)).toBe(true);
    expect(driver.drives[1]!.ended).toBe(true);
    expect(driver.drives[0]!.ended).toBe(false);
    expect(s.runs.running("h_first").map((r) => r.id)).toEqual([own!.id]);
    expect(s.runs.get(coffee!.id)!.status).toBe("stopped");
    expect(s.runs.log(coffee!.id)).toEqual({ steps: [], text: "", thinking: false });
    expect(await s.runs.stopRun("run_none")).toBe(false);
    driver.drives[0]!.finish("Done.");
    await settle(s);
  });

  it("names work by the section of its first card", async () => {
    const { driver, s } = await open();
    s.chat("Build me a way to track my sleep.");
    await until(() => driver.drives.length === 1);
    s.chat("Please plan a coffee shop website with online orders.");
    await until(() => driver.drives.length === 2);
    const run = s.runs.running("h_first")[1]!.id;
    s.runs.named(run, "Coffee shop");
    s.runs.named(run, "Something else");
    expect(s.runs.workNow()["h_first"]![1]!.title).toBe("Coffee shop");
    driver.drives[1]!.finish("Planned.");
    driver.drives[0]!.finish("Done.");
    await settle(s);
    expect(s.runs.topics.recent(s.stage.thread, "h_first", new Set())[0]!.title).toBe("Coffee shop");
  });

  it("keeps an ended run ended when its question resolves late", async () => {
    const { driver, s } = await open();
    s.chat("Build me a way to track my sleep.");
    await until(() => driver.drives.length === 1);
    const id = s.runs.front("h_first")!.id;
    driver.drives[0]!.finish("Done.");
    await settle(s);
    s.runs.setStatus(id, "running");
    expect(s.runs.get(id)!.status).toBe("done");
  });

  it("keeps a run ended when its open question is dropped as it closes", async () => {
    const { driver, s } = await open();
    s.chat("Build me a way to track my sleep.");
    await until(() => driver.drives.length === 1);
    const id = s.runs.front("h_first")!.id;
    const ask = driver.drives[0]!.tools.find((t) => t.name === "ask_user")!;
    const asked = ask.handler({ question: "Naps too?", options: ["Yes", "No"] });
    await until(() => s.runs.get(id)!.status === "waiting");
    driver.drives[0]!.finish("Done.");
    await asked;
    await settle(s);
    expect(s.runs.get(id)!.status).toBe("done");
  });
});
