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
