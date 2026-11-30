import { type Hatchling, serialise } from "@egg/schema";
import { describe, expect, it } from "vitest";
import { applyOps } from "../src/data/ops.ts";
import { BEAT_MS, readBeat } from "../src/hatchlings/heartbeat.ts";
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
    expect(driver.calls[0]).toMatchObject({ model: "haiku", effort: "low", tools: [], writes: false, network: [], resume: null });
    // It sees every hatchling, with its job.
    expect(driver.calls[0]!.prompt).toContain("h_tidy Pip: Keep orders tidy");
    expect(s.nudges.list()).toEqual([]);
    expect(s.spend.report("day").total.tokens).toBe(30);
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
    // A hatchling the egg does not have is left out; with none left, the first hatchling takes it.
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
});
