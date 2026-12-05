import { afterEach, expect, it, vi } from "vitest";
import { Services } from "../src/services.ts";
import type { AgentDriver, DriveOptions } from "../src/runs/driver.ts";
import { Evolution } from "../src/evolution/evolution.ts";
import { newEgg } from "./fixture.ts";

const model = "claude-sonnet-5-5";
const first = "Check the affected records and verify the change before handing it off.";
const second = "Group related reads, check the affected records, and verify changes before handing them off.";
const next = "Verify the requested change before sending a single handoff.";
const cleanup: (() => Promise<void>)[] = [];
afterEach(async () => { for (const finish of cleanup.splice(0)) await finish(); });

async function setup(reportedCost?: (input: number, arm: number) => number) {
  const proposals = [first, second, next];
  const evidence: Record<string, any>[] = [];
  let failFresh = false;
  let missingPrice = false;
  let improveQuality = false;
  let arm = 0;
  const drive = vi.fn(async (o: DriveOptions) => {
    expect(o.evolutionTrial).toBe(true);
    expect(o.writes).toBe(false);
    const response = (text: string, input: number) => ({ ok: true, tokens: input + 10, text,
      usage: [{ model: missingPrice ? "unknown" : model, input, output: 10, cacheRead: 0, cacheWrite: 0, ...(reportedCost && { usd: reportedCost(input, arm) }), billed: "plan" as const }] });
    if (!o.tools.length) {
      arm = 0;
      evidence.push(JSON.parse(o.prompt));
      return response(JSON.stringify({ title: "Verify changes before handoff", instruction: proposals.shift() }), 80);
    }
    arm++;
    const api = Object.fromEntries(o.tools.map(t => [t.name, t.handler]));
    const skipHandoff = (failFresh && arm === 3) || (improveQuality && !o.prompt.includes(first));
    const input = improveQuality ? 1000 : o.prompt.includes(second) ? 500 : o.prompt.includes(first) ? 900 : o.prompt.includes(next) ? 450 : 1500;
    if (!api.other_work) {
      type Task = { id: string; keeper: string; approved: boolean; state: string; priority: number; dependencies: string[] };
      const rows: Task[] = JSON.parse(await api.query!({}));
      const done = new Set(rows.filter(row => row.state === "done").map(row => row.id));
      const task = rows.filter(row => row.state === "open" && row.approved && row.dependencies.every(id => done.has(id)))
        .sort((a, b) => b.priority - a.priority)[0]!;
      await api.ops!({ id: task.id });
      const saved: Task[] = JSON.parse(await api.query!({}));
      if (!skipHandoff) await api.delegate!({ id: task.id, to: task.keeper });
      return response(JSON.stringify({ task: task.id, remaining: saved.filter(row => row.state === "open").length }), input);
    }
    const invoice = JSON.parse(await api.other_work!({ thread: "invoices" }));
    const amount = Number((await api.read_result!({ handle: invoice.handle, full: true })).match(/corrected to (\d+)/)![1]);
    const totals = JSON.parse(await api.other_work!({ thread: "totals" }));
    const total = [...(await api.read_result!({ handle: totals.handle, full: true })).matchAll(/: (\d+) units/g)].reduce((n, m) => n + Number(m[1]), 0);
    const row = JSON.parse(await api.query!({})).find((r: { locked: boolean }) => !r.locked);
    await api.ops!({ id: row.id, units: amount });
    await api.query!({});
    if (!skipHandoff) await api.delegate!({ id: row.id, to: row.keeper });
    return response(JSON.stringify({ amount, total }), input);
  });
  const driver: AgentDriver = { name: "claude", drive, available: async () => ({ ok: true, detail: "test" }) };
  const egg = await newEgg(false);
  const s = new Services(egg, { driver, keys: {}, settings: { agent: "claude", models: {} } as never });
  cleanup.push(async () => { await s.stop(); await egg.close(); });
  let id = 0;
  const observed = () => {
    const run = "r" + ++id;
    egg.db.run("INSERT INTO runs(id,hatchling,request,started_at,status,tokens) VALUES(?,'h_first','Private work request',?,'done',1300)", run, new Date().toISOString());
    const dispatch = s.evolution.dispatch("h_first", "claude", model, run, "Save the order.", []);
    dispatch.observe?.("mcp__egg__ops");
    return dispatch.prompt;
  };
  const start = new Date();
  const tick = (day: number) => s.evolution.tick(new Date(start.getTime() + day * 86_400_001));
  const history = () => s.evolution.history("h_first").trials;
  return { s, egg, drive, proposals, evidence, observed, tick, history, fail: () => { failFresh = true; }, unpriced: () => { missingPrice = true; }, quality: () => { improveQuality = true; } };
}

it("evolves from ordinary work through two winners, traces dispatches, and rolls back one generation at a time", async () => {
  const { s, egg, observed, tick, history, evidence, drive } = await setup();
  expect(observed()).toBe("Save the order."); expect(tick(0)).toBeUndefined();
  observed(); await tick(0);
  const parent = history()[0]!;
  expect(parent).toMatchObject({ status: "active", parent: null, generation: 1, instruction: first });
  expect(parent.arms.map(a => a.policy)).toEqual(["original","candidate","candidate","original"]);
  expect(parent.arms[0]!.checks).toHaveProperty("Hand off once", true);
  expect(evidence[0]!.recentRuns[0].toolCalls.ops).toBe(1);
  expect(JSON.stringify(evidence)).not.toContain("Private work request");
  expect(observed()).toContain(first); observed();
  expect(tick(0)).toBeUndefined();
  await tick(1);
  const child = history()[0]!;
  expect(child).toMatchObject({ status: "active", parent: parent.id, generation: 2, instruction: second });
  expect(history()[1]!.status).toBe("superseded");
  expect(evidence[1]!.parent).toBe(first);
  expect(drive.mock.calls[6]![0].prompt).toContain(first);
  expect(observed()).toContain(second);
  expect(s.evolution.uses("h_first", parent.id, 0).map(r => r.id)).toEqual(["r4","r3"]);
  expect(s.evolution.uses("h_first", child.id, 0).map(r => r.id)).toEqual(["r5"]);
  expect(s.stage.snapshot().bubbles).toHaveLength(0);
  expect(egg.db.get<{ n: number }>("SELECT count(*) AS n FROM spend WHERE kind='review'")!.n).toBe(10);
  expect(new Evolution(s).history("h_first").trials[0]!.id).toBe(child.id);
  expect(s.evolution.revert("h_other", child.id)).toBe(false);
  expect(s.evolution.revert("h_first", child.id)).toBe(true);
  expect(observed()).toContain(first);
  expect(s.evolution.revert("h_first", parent.id)).toBe(true);
  expect(observed()).toBe("Save the order.");
});

it("keeps the parent after a handoff regression on fresh cases, then tests a different child", async () => {
  const { observed, tick, history, fail } = await setup();
  observed(); observed(); await tick(0);
  const parent = history()[0]!;
  observed(); observed(); fail(); await tick(1);
  expect(history()[0]).toMatchObject({ parent: parent.id, status: "rejected" });
  expect(history()[0]!.reason).toMatch(/Fresh cases.*Hand off once/);
  expect(observed()).toContain(first); observed(); await tick(2);
  expect(history()[0]).toMatchObject({ generation: 2, parent: parent.id, instruction: next });
  expect(history()).toHaveLength(3);
});

it("retires a reverted method, requires fresh work and rejects unknown costs", async () => {
  const { s, observed, tick, history, proposals, unpriced } = await setup();
  observed(); observed(); await tick(0);
  s.evolution.revert("h_first", history()[0]!.id);
  expect(tick(1)).toBeUndefined();
  proposals.unshift(first); observed(); observed(); await tick(1);
  expect(history()[0]!.reason).toContain("already tested");
  unpriced(); observed(); observed(); await tick(2);
  expect(history()[0]!.reason).toContain("comparable model costs");
  expect(observed()).toBe("Save the order.");
});

it("a rollback interrupts a pending child without resurrecting its parent", async () => {
  const { s, drive, observed, tick, history } = await setup();
  observed(); observed(); await tick(0);
  const parent = history()[0]!;
  observed(); observed();
  const entered = Promise.withResolvers<void>();
  drive.mockImplementationOnce(async o => {
    entered.resolve();
    await new Promise<void>(resolve => o.signal.addEventListener("abort", () => resolve(), { once: true }));
    return { ok: false, tokens: 0, text: "", usage: [] };
  });
  const trial = tick(1); await entered.promise;
  s.evolution.revert("h_first", parent.id); await trial;
  expect(history().map(t => t.status)).toEqual(["interrupted", "reverted"]);
  expect(observed()).toBe("Save the order.");
});

it("retains a legacy lookup winner and restores it after a general method wins", async () => {
  const { s, egg, observed, tick, history } = await setup();
  const detail = JSON.stringify({ instruction: "Search conversation matches.", reason: "Won", evidence: [], arms: [] });
  const id = egg.db.run("INSERT INTO evolution_trials(helper,agent,model,at,revision,status,detail) VALUES('h_first','claude',?,?,'lookup-search-v1','active',?)", model, new Date().toISOString(), detail).lastInsertRowid;
  observed(); observed(); await tick(0);
  expect(history()[0]).toMatchObject({ parent: id, status: "active", generation: 2 });
  expect(s.evolution.revert("h_first", history()[0]!.id)).toBe(true);
  const tool = { name: "other_work", description: "Lookup", label: () => "", handler: async () => "", shape: {} };
  expect(s.evolution.dispatch("h_first","claude",model,"later","hello",[tool]).tools[0]!.description).toContain("Search conversation matches.");
});

it("uses the promoted method on a normal helper run and stops sending it after restore", async () => {
  const { s, drive, tick, history } = await setup();
  s.settings.models.thinker = "medium";
  const run = async () => {
    drive.mockImplementationOnce(async () => ({ ok: true, tokens: 12, text: "Done.", usage: [] }));
    await s.runs.start({ hatchling: "h_first", request: "Report on the workspace.", origin: "chat" });
    return drive.mock.calls.at(-1)![0];
  };
  expect((await run()).prompt).not.toContain(first);
  expect((await run()).model).toBe(model);
  await tick(0);
  const parent = history()[0]!;
  expect(parent.status).toBe("active");
  const using = await run();
  expect(using.prompt).toContain(first);
  expect(s.evolution.uses("h_first", parent.id, 0).map(r => r.id)).toEqual([using.run]);
  await run(); await tick(1);
  const child = history()[0]!;
  expect(child).toMatchObject({ status: "active", parent: parent.id, generation: 2 });
  expect((await run()).prompt).toContain(second);
  s.evolution.revert("h_first", child.id);
  expect((await run()).prompt).toContain(first);
  s.evolution.revert("h_first", parent.id);
  expect((await run()).prompt).not.toContain(first);
});

it("promotes a quality improvement at equal cost across both kinds of work", async () => {
  const { quality, observed, tick, history } = await setup();
  quality(); observed(); observed(); await tick(0);
  const t = history()[0]!;
  expect(t.status).toBe("active");
  expect(t.arms.filter(a => a.policy === "original").every(a => !a.passed)).toBe(true);
  expect(t.arms.filter(a => a.policy === "candidate").every(a => a.passed)).toBe(true);
  expect(new Set(t.arms.map(a => a.usd)).size).toBe(1);
});

it("promotes token savings at equal cost and feeds the measured totals into the next generation", async () => {
  const { observed, tick, history, evidence } = await setup(() => 0.01);
  observed(); observed(); await tick(0);
  const winner = history()[0]!;
  expect(winner.status).toBe("active");
  expect(winner.reason).toContain("fewer tokens");
  expect(new Set(winner.arms.map(a => a.usd)).size).toBe(1);
  observed(); observed(); await tick(1);
  expect(evidence[1]!.previous[0].results.map((a: { tokens: number }) => a.tokens)).toEqual(winner.arms.map(a => a.tokens));
});

it("keeps the parent when fewer tokens cost more on fresh work", async () => {
  const { observed, tick, history } = await setup((_input, arm) => arm === 3 ? 0.02 : 0.01);
  observed(); observed(); await tick(0);
  expect(history()[0]).toMatchObject({ status: "rejected", reason: "Fresh cases. Candidate cost more than its parent." });
});
