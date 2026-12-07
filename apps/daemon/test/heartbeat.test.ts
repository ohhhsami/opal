import { type Hatchling, serialise } from "@egg/schema";
import { describe, expect, it } from "vitest";
import { applyOps } from "../src/data/ops.ts";
import { BEAT_MS, readBeat, tieToFailures } from "../src/hatchlings/heartbeat.ts";
import { eggTools } from "../src/runs/tools.ts";
import type { AgentDriver, DriveOptions, DriveResult } from "../src/runs/driver.ts";
import { Services } from "../src/services.ts";
import { newEgg } from "./fixture.ts";

const settings = { egg: "Test", agent: "fake" as const, ears: "live" as const, speaks: false, speakVoice: "", models: { voice: "", drawer: "", thinker: null, helper: null, judge: "", hear: "", speak: "" }, sandbox: false };
const tidier: Hatchling = { id: "h_tidy", name: "Pip", job: "Keep orders tidy", kind: "tidier", runs: "local", schedule: "manual", scope: { read: ["c_orders"], write: ["c_orders"], definition: false, internet: false }, approval: { auto: [], ask: [] }, budget: { tokensPerRun: 30000, runsPerDay: 20 }, createdBy: "h_first", why: "x" };

/** A small model that answers what `reply` makes of the notes it is shown, and keeps every call. */
class Reader implements AgentDriver {
  readonly name = "claude";
  calls: DriveOptions[] = [];
  reply: (prompt: string) => string;
  constructor(reply: (prompt: string) => string) { this.reply = reply; }
  async available() { return { ok: true, detail: "scripted" }; }
  async drive(o: DriveOptions): Promise<DriveResult> {
    this.calls.push(o);
    return { ok: true, text: this.reply(o.prompt), tokens: 30, usage: [{ model: "haiku", input: 25, output: 5, cacheRead: 0, cacheWrite: 0, billed: "plan" }] };
  }
}

const NONE = `{"nudges": []}`;
const TWO = JSON.stringify({ nudges: [
  { kind: "do", title: "Chairs order is overdue", detail: "Due 2 days ago, still open", who: ["h_tidy", "h_first"], label: "Close it", task: "Ask whether the chairs order shipped." },
  { kind: "improve", title: "Orders page never opened", detail: "Opened 0 times in 14 days", who: ["h_gone"], label: "Rework", task: "Rework the orders page." },
] });

async function setup(reply: (p: string) => string, more: { heartbeat?: boolean } = {}) {
  const egg = await newEgg();
  await egg.store.userEdit([{ path: "hatchlings/h_tidy.json", content: serialise(tidier) }], "A helper");
  await egg.store.flush();
  const driver = new Reader(reply);
  const s = new Services(egg, { driver, settings: { ...settings, ...more }, keys: {} });
  return { s, driver };
}
const later = (t: Date, ms: number) => new Date(t.getTime() + ms);

describe("the heartbeat", () => {
  it("waits 15 minutes from the first tick, then looks once on the small model with no tools", async () => {
    const { s, driver } = await setup(() => NONE);
    const t0 = new Date();
    expect(s.heartbeat.due(t0)).toBe(false);
    expect(s.heartbeat.due(later(t0, BEAT_MS - 1000))).toBe(false);
    expect(s.heartbeat.due(later(t0, BEAT_MS + 1000))).toBe(true);
    expect(await s.heartbeat.beat(later(t0, BEAT_MS + 1000))).toEqual([]);
    expect(driver.calls).toHaveLength(1);
    expect(driver.calls[0]).toMatchObject({ model: "claude-haiku-5-5", effort: "low", tools: [], writes: false, network: [], resume: null });
    // It sees every hatchling, with its job.
    expect(driver.calls[0]!.prompt).toContain("h_tidy Pip: Keep orders tidy");
    expect(s.nudges.list()).toEqual([]);
    expect(s.spend.report("day").total.tokens).toBe(30);
  });

  it("brings back what waits for the owner's answer inside the nudge, and runs no helper for it", async () => {
    const { s } = await setup(() => NONE);
    const p = s.proposals.create({ hatchling: "h_tidy", kind: "question", title: "Write when nobody answered?", why: "x", payload: {} });
    // It sees what waits, by id.
    expect(s.heartbeat.notes().join("\n")).toContain(`${p.id} Write when nobody answered?`);
    const drafts = readBeat(JSON.stringify({ nudges: [
      { kind: "do", title: "Answer the posting question", detail: "Pip waits for a yes or no.", who: ["h_tidy"], label: "Answer", opens: p.id },
      { kind: "do", title: "Answer a question gone", detail: "x", who: ["h_tidy"], label: "Answer", opens: "pr_gone" },
    ] }));
    expect(drafts).toHaveLength(2);
    const [n, ...rest] = s.nudges.raise(drafts);
    // One naming nothing that waits is not raised: its button would do nothing.
    expect(rest).toEqual([]);
    expect(n!.opens).toEqual({ kind: "proposal", id: p.id });
    const started: unknown[] = [];
    s.runs.start = (async (i: unknown) => { started.push(i); return undefined; }) as never;
    // Answered, the reminder goes with it.
    await s.proposals.decide(p.id, false);
    expect(s.nudges.list()).toEqual([]);
    expect(s.nudges.decide(n!.id, true)).toBe(false);
    expect(started).toEqual([]);
  });

  it("opens a page for a look of the owner's own, and runs no helper when taken", async () => {
    const { s } = await setup(() => NONE);
    const page = Object.keys(s.egg.definition.pages)[0]!;
    const [n] = s.nudges.raise(readBeat(JSON.stringify({ nudges: [{ kind: "do", title: "Orders overdue", detail: "x", who: ["h_tidy"], label: "Open orders", opens: page }] })));
    expect(n!.opens).toEqual({ kind: "page", id: page });
    const started: unknown[] = [];
    s.runs.start = (async (i: unknown) => { started.push(i); return undefined; }) as never;
    expect(s.nudges.decide(n!.id, true)).toBe(true);
    expect(started).toEqual([]);
  });

  it("keeps a complete explanation of the recorded opens", () => {
    const detail = "You opened the weekly plan 9 times and have yet to open the shopping checklist.";
    const text = JSON.stringify({ nudges: [{ title: "Link the checklist", detail, task: "Add the link." }] });
    expect(readBeat(text)[0]?.detail).toBe(detail);
  });

  it("counts a view as opened even when it falls outside the 30 most used items", async () => {
    const { s } = await setup(() => NONE);
    expect(s.growth.usageNotes()).toContain("Never opened: v_orders_main");
    for (let i = 0; i < 30; i++) s.egg.db.run("INSERT INTO usage (key, count) VALUES (?, 2)", `page:p_${i}`);
    s.egg.db.run("INSERT INTO usage (key, count) VALUES ('view:v_orders_main', 1)");
    expect(s.growth.usageNotes()).toContain("Never opened: none");
  });

  it("costs nothing when nothing changed since the last look", async () => {
    const { s, driver } = await setup(() => NONE);
    const t = new Date();
    await s.heartbeat.beat(t);
    await s.heartbeat.beat(later(t, BEAT_MS));
    expect(driver.calls).toHaveLength(1);
    applyOps(s.egg.data, { actor: "user", ops: [{ op: "record.create", collection: "c_orders", id: "r_a", data: { f_name: "Chairs", f_due: new Date(Date.now() - 2 * 86_400_000).toISOString().slice(0, 10), f_status: "o_open" } }] });
    await s.heartbeat.beat(later(t, BEAT_MS * 2));
    expect(driver.calls).toHaveLength(2);
    expect(driver.calls[1]!.prompt).toContain("Overdue and not done");
  });

  it("raises nudges across hatchlings, leaving out ones it does not know, and never the same one twice in a day", async () => {
    const { s, driver } = await setup(() => TWO);
    const t = new Date();
    await s.heartbeat.beat(t);
    const open = s.nudges.list();
    expect(open).toHaveLength(2);
    expect(open[0]).toMatchObject({ kind: "do", title: "Chairs order is overdue", detail: "Due 2 days ago, still open", hatchlings: ["h_tidy", "h_first"], label: "Close it" });
    // A hatchling the egg does not have is left out; with none left, Opal takes it.
    expect(open[1]).toMatchObject({ kind: "improve", title: "Orders page never opened", hatchlings: ["h_first"] });
    // The task is the hatchling's, not shown.
    expect(open[0]).not.toHaveProperty("task");
    s.egg.db.setMeta("heartbeat:key", "changed");
    await s.heartbeat.beat(later(t, BEAT_MS));
    expect(driver.calls.at(-1)!.prompt).toContain("Already raised today");
    expect(s.nudges.list()).toHaveLength(2);
  });

  it("taking a nudge starts its first hatchling on the task; putting it away does not", async () => {
    const { s } = await setup(() => TWO);
    const started: { hatchling: string; request: string }[] = [];
    s.runs.start = (async (i: { hatchling: string; request: string }) => { started.push(i); return undefined; }) as never;
    await s.heartbeat.beat(new Date());
    const [a, b] = s.nudges.list();
    expect(s.nudges.decide(a!.id, true)).toBe(true);
    expect(started).toEqual([expect.objectContaining({ hatchling: "h_tidy", request: expect.stringContaining("Ask whether the chairs order shipped.") })]);
    expect(started[0]!.request).toMatch(/It concerns .+ too\./);
    expect(s.nudges.decide(b!.id, false)).toBe(true);
    expect(started).toHaveLength(1);
    expect(s.nudges.list()).toEqual([]);
    expect(s.nudges.decide(a!.id, true)).toBe(false);
  });

  it("a nudge taken with the owner's words carries them to the hatchling", async () => {
    const { s } = await setup(() => TWO);
    const started: { request: string; extra?: string }[] = [];
    s.runs.start = (async (i: { request: string; extra?: string }) => { started.push(i); return undefined; }) as never;
    await s.heartbeat.beat(new Date());
    const [a] = s.nudges.list();
    expect(s.nudges.decide(a!.id, true, "  only the chairs, not the desks ")).toBe(true);
    expect(started[0]!.request).toContain("The owner wrote with it: only the chairs, not the desks");
    expect(started[0]!.extra).toContain("as they wrote");
  });

  it("is quiet while the owner is talking, while three wait, and when turned off", async () => {
    const { s } = await setup(() => NONE);
    const t = new Date();
    s.egg.db.setMeta("heartbeat:last", String(t.getTime() - BEAT_MS * 2));
    expect(s.heartbeat.due(t)).toBe(true);
    s.stage.bubble("user", "Hello");
    expect(s.heartbeat.due(later(new Date(), 60_000))).toBe(false);
    expect(s.heartbeat.due(later(new Date(), 4 * 60_000))).toBe(true);
    s.nudges.raise([1, 2, 3].map((i) => ({ kind: "do" as const, title: `Thing ${i}`, detail: "", hatchlings: ["h_first"], label: "Do it", task: "x" })));
    expect(s.heartbeat.due(later(new Date(), 4 * 60_000))).toBe(false);
    const off = await setup(() => NONE, { heartbeat: false });
    off.s.heartbeat.due(t);
    expect(off.s.heartbeat.due(later(t, BEAT_MS * 2))).toBe(false);
  });

  it("reads only short, plain nudges with a task", () => {
    expect(readBeat(NONE)).toEqual([]);
    expect(readBeat("not json")).toEqual([]);
    expect(readBeat(`{"nudges": [{"title": "${"word ".repeat(20)}", "task": "x"}]}`)).toEqual([]);
    expect(readBeat(`Sure: {"nudges": [{"title": "Plan Tokyo packing", "task": "Make a packing list."}]}`)).toEqual([{ kind: "improve", title: "Plan Tokyo packing", detail: "", hatchlings: ["h_first"], label: "Do it", task: "Make a packing list." }]);
  });

  describe("failed runs", () => {
    const ago = (min: number) => new Date(Date.now() - min * 60_000).toISOString();
    const run = (s: Services, id: string, hatchling: string, status: string, endedMin: number, note: string | null = null) =>
      s.egg.db.run("INSERT INTO runs (id, hatchling, request, status, started_at, ended_at, note) VALUES (?, ?, 'Update the rules', ?, ?, ?, ?)", id, hatchling, status, ago(endedMin + 1), ago(endedMin), note);
    const RERUN = (runs: string[]) => JSON.stringify({ nudges: [{ kind: "do", title: "Re-run failed rule updates", detail: "Two updates failed", who: ["h_tidy"], label: "Re-run", task: "Run the two updates again.", runs }] });

    it("leaves out a failure once a later run of the same hatchling worked", async () => {
      const { s, driver } = await setup(() => NONE);
      run(s, "run_a", "h_tidy", "failed", 40, "You've hit your limit · resets Dec 6");
      run(s, "run_b", "h_first", "failed", 30);
      run(s, "run_c", "h_tidy", "done", 20);
      await s.heartbeat.beat(new Date());
      const prompt = driver.calls[0]!.prompt;
      expect(prompt).toContain("run_b h_first");
      expect(prompt).not.toContain("run_a");
    });

    it("takes back a nudge about failed runs when the hatchling's next run works, and never raises it again in other words", async () => {
      let reply = RERUN(["run_a", "run_made_up"]);
      const { s } = await setup(() => reply);
      run(s, "run_a", "h_tidy", "failed", 40);
      await s.heartbeat.beat(new Date());
      expect(s.nudges.list()).toHaveLength(1);
      // The same failure under another title is not raised twice.
      reply = RERUN(["run_a"]).replace("Re-run failed rule updates", "Retry the rule updates");
      s.egg.db.setMeta("heartbeat:key", "changed");
      await s.heartbeat.beat(later(new Date(), BEAT_MS));
      expect(s.nudges.list()).toHaveLength(1);
      // Another hatchling's run working changes nothing; its own does.
      run(s, "run_x", "h_first", "done", 1);
      expect(s.nudges.settle()).toBe(0);
      run(s, "run_c", "h_tidy", "done", 1);
      s.egg.stream.emit({ type: "run", run: "run_c", hatchling: "h_tidy", event: { type: "status", status: "done" } });
      await new Promise((r) => setTimeout(r, 0));
      expect(s.nudges.list()).toEqual([]);
    });

    it("ties a failure nudge that names no run to its hatchlings' standing failures", () => {
      const standing = [{ id: "run_a", hatchling: "h_tidy" }, { id: "run_b", hatchling: "h_other" }];
      const [failure, other] = tieToFailures([...readBeat(RERUN([])), ...readBeat(TWO).slice(0, 1)], standing);
      expect(failure!.runs).toEqual(["run_a"]);
      expect(other).not.toHaveProperty("runs");
      expect(readBeat(RERUN(["run_a", "not-a-run"]))[0]!.runs).toEqual(["run_a"]);
    });

    it("lets a hatchling put away a nudge that names it, and Opal any", async () => {
      const { s } = await setup(() => NONE);
      const [mine, chiefs] = s.nudges.raise([
        { kind: "do", title: "Tidy orders", detail: "", hatchlings: ["h_tidy"], label: "Do it", task: "x" },
        { kind: "do", title: "Plan the week", detail: "", hatchlings: ["h_first"], label: "Do it", task: "y" },
      ]);
      const tool = (id: string) => eggTools(s, { id: "run_x", hatchling: s.egg.definition.hatchlings[id]!, tree: null }).find((t) => t.name === "nudges")!;
      expect(await tool("h_tidy").handler({})).toBe(`${mine!.id}: Tidy orders`);
      expect(await tool("h_tidy").handler({ put_away: chiefs!.id })).toMatch(/No such card/);
      expect(await tool("h_tidy").handler({ put_away: mine!.id })).toBe("Put away.");
      expect(await tool("h_first").handler({ put_away: chiefs!.id })).toBe("Put away.");
      expect(s.nudges.list()).toEqual([]);
    });
  });
});
