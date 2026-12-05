import { describe, expect, it } from "vitest";
import type { AgentDriver, DriveOptions, DriveResult } from "../src/runs/driver.ts";
import { applyOps } from "../src/data/ops.ts";
import { Services } from "../src/services.ts";
import { newEgg } from "./fixture.ts";

const settings = { egg: "Test", agent: "fake" as const, ears: "local" as const, models: { voice: "", drawer: "", thinker: null, helper: null, judge: "", hear: "" }, sandbox: false };
const until = async (test: () => boolean) => { for (let i = 0; i < 2500 && !test(); i++) await new Promise((r) => setTimeout(r, 8)); expect(test()).toBe(true); };

/** Every stretch lasts until the test ends it: well, or as a failure. */
class SlowDriver implements AgentDriver {
  readonly name = "slow";
  drives: { prompt: string; finish: (say: string, ok?: boolean) => void; ended: boolean }[] = [];
  async available() { return { ok: true, detail: "" }; }
  drive(o: DriveOptions): Promise<DriveResult> {
    return new Promise((resolve) => {
      const d = { prompt: o.prompt, ended: false, finish: (say: string, ok = true) => resolve({ ok, text: say, tokens: 10, session: `s${this.drives.indexOf(d)}`, ...(ok ? {} : { error: "broke" }) }) };
      this.drives.push(d);
      o.signal.addEventListener("abort", () => { d.ended = true; resolve({ ok: false, text: "", tokens: 5, session: `s${this.drives.indexOf(d)}` }); }, { once: true });
    });
  }
}
const open = async () => { const driver = new SlowDriver(); const s = new Services(await newEgg(), { driver, settings, keys: {} } as never); return { driver, s }; };
const asked = (s: Services) => s.egg.db.all<{ text: string; status: string; note: string | null }>("SELECT text, status, note FROM requests ORDER BY at, rowid");

describe("what the owner asked, kept until it is really done", () => {
  it("closes a request when its answer comes back", async () => {
    const { driver, s } = await open();
    s.chat("What day is it today?");
    await until(() => driver.drives.length === 1);
    expect(asked(s)).toEqual([{ text: "What day is it today?", status: "working", note: null }]);
    driver.drives[0]!.finish("Monday.");
    await until(() => asked(s)[0]!.status === "done");
    expect(s.runs.requests.pending(s.stage.thread)).toEqual([]);
  });

  it("opens no request for small talk, and looks back at none", async () => {
    const { driver, s } = await open();
    s.chat("Hey, how are you?");
    await until(() => driver.drives.length === 1);
    await new Promise((r) => setTimeout(r, 20));
    expect(asked(s)).toEqual([]);
    driver.drives[0]!.finish("Good, you?");
    await until(() => s.runs.running().length === 0);
    expect(asked(s)).toEqual([]);
  });

  it("opens none when a sure judge calls it talk, and one when it calls it work", async () => {
    const { driver, s } = await open();
    s.judge = async (state, qs) => (qs[0]?.name === "turn" ? [{ type: "choice", name: "turn", choice: state.includes("weekend") ? "talk" : "quick", confidence: 0.9 }] : null);
    s.chat("My weekend was lovely, we went to the sea");
    await until(() => driver.drives.length === 1);
    driver.drives[0]!.finish("Sounds lovely.");
    await until(() => s.runs.running().length === 0);
    expect(asked(s)).toEqual([]);
    s.chat("Note that the sea was cold");
    await until(() => asked(s).length === 1);
    expect(asked(s)[0]).toMatchObject({ text: "Note that the sea was cold", status: "working" });
  });

  it("keeps it waiting for the owner when the reply asks for a yes", async () => {
    const { driver, s } = await open();
    s.judge = async (_state, qs) => (qs[0]?.name === "left" ? [{ type: "choice", name: "left", choice: "you", confidence: 0.9 }] : null);
    s.chat("Set up my coffee shop with suppliers and an online store.");
    await until(() => driver.drives.length === 1);
    driver.drives[0]!.finish("Here is the plan. Shall I build it?");
    await until(() => asked(s)[0]!.status === "waiting");
    expect(s.runs.requests.pending(s.stage.thread)[0]).toMatchObject({ status: "waiting", note: "Waiting for you", title: "Coffee shop with suppliers", ownerWords: "Set up my coffee shop with suppliers and an online store." });
  });

  it("keeps a failed request open, keeps it out of unrelated chat and picks it up on retry", async () => {
    const { driver, s } = await open();
    s.chat("Save my birth details: York, 1 January 2000.");
    await until(() => driver.drives.length === 1);
    driver.drives[0]!.finish("", false);
    await until(() => asked(s)[0]!.status === "open" && s.runs.running().length === 0);
    // Unrelated dialogue does not inherit the backlog.
    s.chat("What day is it today?");
    await until(() => driver.drives.length === 2);
    expect(driver.drives[1]!.prompt).not.toContain('Still not done for the user in this conversation');
    expect(driver.drives[1]!.prompt).not.toContain('"Save my birth details: York, 1 January 2000."');
    driver.drives[1]!.finish("Monday.");
    await until(() => s.runs.running().length === 0);
    const id = s.runs.requests.pending(s.stage.thread)[0]!.id;
    expect(s.carryOn(id)).toBe(true);
    await until(() => driver.drives.length === 3);
    expect(driver.drives[2]!.prompt).toContain("carry on with this");
    expect(s.runs.requests.get(id)!.status).toBe("working");
    driver.drives[2]!.finish("Saved.");
    await until(() => s.runs.requests.get(id)!.status === "open");
    expect(asked(s).map((r) => r.status)).toEqual(["open", "done"]);
  });

  it("continues from the named missing step and checks the saved work before writing again", async () => {
    const { driver, s } = await open();
    const queue = "1. Match portions and recipes.\n2. Save buying links.";
    const report = "I saved the recipes. The buying links are missing.";
    s.judge = async (state, questions) => {
      const q = questions.find(q => q.name === "left");
      if (q?.type !== "choice") return null;
      expect(state).toContain(queue);
      expect(q.choices.some(c => c.value === "step_1" && c.description.includes("Save buying links."))).toBe(true);
      return [{ type: "choice", name: "left", choice: state.includes(report) ? "step_1" : "done", confidence: 0.95 }];
    };
    const first = s.runs.start({ hatchling: "h_first", request: "Match the recipes and save the buying links.", origin: "chat", queue });
    await until(() => driver.drives.length === 1);
    driver.drives[0]!.finish(report);
    await first;
    const [request] = s.runs.requests.pending(s.stage.thread);
    expect(request).toMatchObject({ nextStep: "Save buying links.", said: report });
    expect(s.carryOn(request!.id)).toBe(true);
    await until(() => driver.drives.length === 2);
    expect(driver.drives[1]!.prompt).toContain("Inspect the actual saved work first");
    expect(driver.drives[1]!.prompt).toContain("Previously identified unfinished step: Save buying links.");
    expect(driver.drives[1]!.prompt).toContain(report);
    applyOps(s.egg.data, { actor: "h_first", run: s.runs.requests.get(request!.id)!.run!, reason: "Saved buying links", ops: [{op:"record.create", collection:"c_orders", data:{f_name:"Buying links"}}] });
    driver.drives[1]!.finish("The links are saved. Store availability may change.");
    await until(() => s.runs.requests.get(request!.id)?.status === "done");
    expect(s.runs.requests.inView()).toEqual([]);
  });

  it("checks an old partial report once without asking the owner what to retry", async () => {
    const { driver, s } = await open();
    const requests = s.runs.requests;
    requests.opened(s.stage.thread, "h_first", "Match and save the meal details.", "old-menu");
    const id = requests.ofRun("old-menu")!;
    requests.reopen(id, "Part of it is left");
    s.egg.db.run("UPDATE requests SET said = ? WHERE id = ?", "I saved the menu in the Library.", id);
    s.resumeInterrupted();
    s.resumeInterrupted();
    await until(() => driver.drives.length === 1);
    expect(driver.drives[0]!.prompt).toContain("Check the original artifact");
    expect(driver.drives[0]!.prompt).toContain("I saved the menu in the Library.");
    driver.drives[0]!.finish("All requested meal details are saved.");
    await until(() => requests.get(id)?.status === "open" && requests.get(id)?.note === "Completion unconfirmed");
    s.resumeInterrupted();
    expect(driver.drives).toHaveLength(1);
  });

  it("drops what the owner stops, and carries what new words stop without cancelling it", async () => {
    const { driver, s } = await open();
    s.judge = async (_state, qs) => (qs[0]?.name === "busy" ? [{ type: "choice", name: "busy", choice: "stop", confidence: 0.9 }] : null);
    s.chat("Build me a coffee shop with suppliers.");
    await until(() => driver.drives.length === 1);
    s.chat("And a gym routine with my nutrition, three days a week.");
    await until(() => driver.drives.length === 2);
    // The coffee shop rides with the new run, so it is done only when that is.
    expect(asked(s).map((r) => r.status)).toEqual(["working", "working"]);
    await s.runs.stop("h_first", "all", true);
    await until(() => asked(s).every((r) => r.status === "dropped"));
  });

  it("leaves what a restart cut off still to do", async () => {
    const { driver, s } = await open();
    s.chat("Build me a reading list.");
    await until(() => driver.drives.length === 1);
    await s.stop();
    await until(() => asked(s)[0]!.status === "open");
    expect(asked(s)[0]!.note).toBe("Stopped before it was done");
    expect(s.runs.requests.drop(s.runs.requests.pending(s.stage.thread)[0]!.id)).toBe(true);
    expect(s.runs.requests.pending(s.stage.thread)).toEqual([]);
  });
});
