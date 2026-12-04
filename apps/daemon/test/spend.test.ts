import { serialise } from "@egg/schema";
import { describe, expect, it } from "vitest";
import { FakeDriver } from "../src/runs/fake.ts";
import { Services } from "../src/services.ts";
import { Spend } from "../src/spend/ledger.ts";
import { priceOf, voicePrice } from "../src/spend/prices.ts";
import { newEgg, orders } from "./fixture.ts";

const settings = { egg: "Test", agent: "fake" as const, models: { voice: "", drawer: "", thinker: null, helper: null, judge: "" }, sandbox: false };
const noon = new Date(2026, 10, 25, 12);
const at = (daysAgo: number, hour = 9) => new Date(2026, 10, 25 - daysAgo, hour);

describe("prices", () => {
  it("prices a model it knows and leaves one it does not", () => {
    expect(priceOf("claude-opus-5-5", { input: 1e6, output: 1e6, cacheRead: 1e6, cacheWrite: 1e6 })).toBeCloseTo(4 + 20 + 0.2 + 5);
    expect(priceOf("claude-fable-5-2[1m]", { input: 1e6, output: 0, cacheRead: 0, cacheWrite: 0 })).toBe(8);
    expect(priceOf("gpt-6-luna", { input: 1e6, output: 1e6, cacheRead: 0, cacheWrite: 0 })).toBeCloseTo(0.6);
    expect(priceOf("something-new", { input: 5, output: 5, cacheRead: 0, cacheWrite: 0 })).toBeNull();
    expect(voicePrice(60, false)).toBeCloseTo(0.05);
    expect(voicePrice(60, true)).toBeCloseTo(0.02);
  });
});

describe("the ledger", () => {
  it("names the model the latest run thought with, not its small helper", async () => {
    const spend = new Spend((await newEgg(false)).db);
    expect(spend.thinker()).toBeNull();
    spend.add({ kind: "build", billed: "plan", run: "run_1", model: "claude-sonnet-5-5", input: 10, output: 900 });
    spend.add({ kind: "build", billed: "plan", run: "run_2", model: "claude-haiku-5-5", input: 400, output: 6 });
    spend.add({ kind: "build", billed: "plan", run: "run_2", model: "claude-opus-5-5", input: 12, output: 7000 });
    spend.add({ kind: "check", billed: "key", model: "gpt-6-luna", input: 200 });
    expect(spend.thinker()).toBe("claude-opus-5-5");
  });

  it("tells paid from plan, and counts what has no price apart", async () => {
    const spend = new Spend((await newEgg(false)).db);
    spend.add({ kind: "build", billed: "plan", hatchling: "h_first", module: "shop", model: "claude-opus-5-5", input: 1e6, output: 1e5, at: at(0) });
    spend.add({ kind: "canvas", billed: "key", hatchling: "h_first", model: "gpt-6-luna", input: 2e6, at: at(0) });
    spend.add({ kind: "voice", billed: "key", hatchling: "h_first", seconds: 120, usd: voicePrice(120, false), at: at(0) });
    spend.add({ kind: "cloud", billed: "plan", hatchling: "h_scout", input: 5000, usd: null, at: at(0) });
    const r = spend.report("day", noon);
    expect(r.total.plan).toBeCloseTo(4 + 2);
    expect(r.total.paid).toBeCloseTo(0.2 + 0.1);
    expect(r.total.unpriced).toBe(5000);
    expect(r.total.seconds).toBe(120);
    expect(r.buckets).toHaveLength(24);
    expect(r.buckets[9]!.tokens).toBe(r.total.tokens);
    expect(r.buckets[9]!.parts.kinds.map((k) => k.id)).toEqual(["build", "canvas", "voice", "cloud"]);
    expect(r.buckets[9]!.parts.modules.map((m) => [m.id, Math.round(m.plan)])).toEqual([["shop", 6], [null, 0]]);
    expect(r.buckets[8]!.parts.hatchlings).toEqual([]);
    expect(r.hatchlings.map((h) => h.id)).toEqual(["h_first", "h_scout"]);
    expect(r.modules.map((m) => m.id)).toEqual(["shop", null]);
    expect(r.kinds.map((k) => k.id)).toEqual(["build", "canvas", "voice", "cloud"]);
  });

  it("keeps to its period, a day to a bucket", async () => {
    const spend = new Spend((await newEgg(false)).db);
    for (const d of [0, 1, 6, 7, 29, 30]) spend.add({ kind: "think", billed: "plan", model: "claude-opus-5-5", input: 1000, at: at(d) });
    expect(spend.report("day", noon).total.tokens).toBe(1000);
    const week = spend.report("week", noon);
    expect(week.total.tokens).toBe(3000);
    expect(week.buckets.map((b) => b.tokens)).toEqual([1000, 0, 0, 0, 0, 1000, 1000]);
    expect(spend.report("month", noon).total.tokens).toBe(5000);
  });

  it("breaks mixed model usage down by period and bucket without losing billing or unknown models", async () => {
    const spend = new Spend((await newEgg(false)).db);
    const claude = "claude-opus-5-5";
    const gpt = "gpt-6-luna";
    spend.add({ kind: "build", billed: "plan", model: claude, input: 1e6, cacheRead: 600, usd: 4, at: at(1) });
    spend.add({ kind: "think", billed: "key", model: claude, output: 100, usd: 0.5, at: at(0) });
    spend.add({ kind: "think", billed: "plan", model: gpt, input: 2e6, at: at(0) });
    spend.add({ kind: "cloud", billed: "plan", input: 5000, at: at(2) });

    const week = spend.report("week", noon);
    expect(week.models).toMatchObject([
      { id: claude, tokens: 1000100, cached: 600, plan: 4, paid: 0.5 },
      { id: gpt, tokens: 2e6, plan: 0.2, paid: 0 },
      { id: null, tokens: 5000, unpriced: 5000, plan: 0, paid: 0 },
    ]);
    expect(week.buckets[6]!.parts.models).toMatchObject([{ id: claude, paid: 0.5, plan: 0 }, { id: gpt, paid: 0, plan: 0.2 }]);
    expect(week.buckets[5]!.parts.models).toMatchObject([{ id: claude, plan: 4 }]);
    expect(week.buckets[4]!.parts.models).toEqual([week.models[2]]);
    expect(week.buckets[3]!.parts.models).toEqual([]);
    const day = spend.report("day", noon);
    expect(day.models).toEqual(week.buckets[6]!.parts.models);
    expect(day.buckets[9]!.parts.models).toEqual(day.models);
    expect(spend.report("month", noon).models).toEqual(week.models);
  });

  it("writes a keyed row again instead of adding to it, and shares a use between modules", async () => {
    const spend = new Spend((await newEgg(false)).db);
    spend.add({ key: "cloud:h_scout:d", kind: "cloud", billed: "plan", input: 100, usd: null, at: at(0) });
    spend.add({ key: "cloud:h_scout:d", kind: "cloud", billed: "plan", input: 900, usd: null, at: at(0) });
    spend.share({ kind: "build", billed: "key", input: 1000, usd: 1, at: at(0) }, ["a", "b"]);
    const r = spend.report("day", noon);
    expect(r.total.tokens).toBe(1900);
    expect(r.modules.filter((m) => m.id).map((m) => [m.id, m.tokens, m.paid])).toEqual([["a", 500, 0.5], ["b", 500, 0.5]]);
  });
});

describe("a run in the ledger", () => {
  it("goes against the module it built, and against none when it built nothing", async () => {
    const egg = await newEgg(false);
    await egg.store.userEdit([{ path: "egg.json", content: serialise({ ...egg.definition.egg, modules: [{ id: "shop", name: "Shop" }] }) }], "Module");
    await egg.store.flush();
    const driver = new FakeDriver([
      { files: { "collections/c_orders.json": { ...orders, module: "shop" } }, say: "Built.", tokens: 400, model: "claude-opus-5-5" },
      { say: "Nothing to change.", tokens: 50, model: "claude-opus-5-5" },
    ]);
    const s = new Services(egg, { driver, settings, keys: {} });
    const built = await s.runs.start({ hatchling: "h_first", request: "Track orders", origin: "chat" });
    expect(built?.merged).toBe(true);
    await s.runs.start({ hatchling: "h_first", request: "How many orders", origin: "chat" });
    const r = s.spend.report("day");
    expect(r.modules.map((m) => [m.id, m.tokens])).toEqual([["shop", 400], [null, 50]]);
    expect(r.kinds.map((k) => [k.id, k.tokens])).toEqual([["build", 400], ["think", 50]]);
    expect(r.hatchlings.map((h) => h.id)).toEqual(["h_first"]);
    expect(r.total.plan).toBeCloseTo((450 * 4) / 1e6);
    expect(r.total.paid).toBe(0);
  });
});

describe("a resumed session", () => {
  it("writes what each turn added, not the session's running total", async () => {
    const egg = await newEgg(false);
    const model = "claude-opus-5-5";
    const driver = new FakeDriver([
      { say: "One.", tokens: 1000, cacheRead: 5000, usd: 1, model, sessionTotals: true },
      { say: "Two.", tokens: 1500, cacheRead: 9000, usd: 1.5, model, sessionTotals: true },
      { say: "Three.", tokens: 2500, cacheRead: 20000, usd: 2.5, model, sessionTotals: true },
    ]);
    const s = new Services(egg, { driver, settings, keys: {} });
    for (const request of ["a", "b", "c"]) await s.runs.start({ hatchling: "h_first", request, origin: "chat" });
    const r = s.spend.report("day");
    expect(r.total.tokens).toBe(2500);
    expect(r.total.cached).toBe(20000);
    expect(r.total.plan).toBeCloseTo(2.5);
  });

  it("corrects rows written with running totals, once, and carries on from the last total", async () => {
    const egg = await newEgg(false);
    const db = egg.db;
    const model = "claude-opus-5-5";
    const run = (id: string, session: string) => db.run("INSERT INTO runs (id, hatchling, request, status, started_at, session) VALUES (?, 'h_first', 'x', 'done', ?, ?)", id, new Date().toISOString(), session);
    run("r1", "s1"); run("r2", "s1"); run("r3", "s1"); run("r4", "s2");
    const row = (runId: string, input: number, cacheRead: number, usd: number, module: string | null = null) =>
      db.run("INSERT INTO spend (at, kind, hatchling, module, run, model, billed, input, cache_read, usd) VALUES (?, 'think', 'h_first', ?, ?, ?, 'plan', ?, ?, ?)", new Date().toISOString(), module, runId, model, input, cacheRead, usd);
    row("r1", 100, 1000, 1);
    row("r2", 250, 3000, 2.5);
    row("r3", 150, 2000, 1.5, "a"); row("r3", 150, 2000, 1.5, "b");
    row("r4", 40, 0, 0.4);
    const spend = new Spend(db);
    let t = spend.report("day").total;
    expect([t.tokens, t.cached]).toEqual([340, 4000]);
    expect(t.plan).toBeCloseTo(3.4);
    new Spend(db);
    t = spend.report("day").total;
    expect(t.tokens).toBe(340);
    const s = new Services(egg, { driver: new FakeDriver([{ say: "Four.", tokens: 400, cacheRead: 5000, usd: 4, model, sessionTotals: true }]), settings, keys: {} });
    egg.db.setMeta(`session:h_first:${s.stage.thread}`, "fake");
    egg.db.setMeta("spent:fake", egg.db.meta("spent:s1")!);
    await s.runs.start({ hatchling: "h_first", request: "d", origin: "chat" });
    t = s.spend.report("day").total;
    expect(t.tokens).toBe(440);
    expect(t.plan).toBeCloseTo(4.4);
  });
});
