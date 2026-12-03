import { describe, expect, it } from "vitest";
import { CALL_LIMITS, type CallRecord, type StreamEventBody } from "@egg/schema";
import { callTool } from "../src/cloud/call-log.ts";
import { CALL_MS, Calls } from "../src/cloud/calls.ts";
import { FakeDriver } from "../src/runs/fake.ts";
import { Services } from "../src/services.ts";
import { voicePrice } from "../src/spend/prices.ts";
import { newEgg } from "./fixture.ts";

const base = { egg: "Test", agent: "fake" as const, ears: "live" as const, models: { voice: "", drawer: "", thinker: null, helper: null, judge: "", hear: "" }, sandbox: false };
const record = (over: Partial<CallRecord>): CallRecord => ({ id: "live_1", dir: "in", who: "owner", name: "Theo", state: "ended", at: new Date(Date.now() - 120_000).toISOString(), endedAt: new Date(Date.now() - 30_000).toISOString(), seconds: 90, model: "gpt-live-1", helper: { model: "gpt-6-luna", input: 600, output: 200, cached: 400 }, reason: "remote_hangup", ...over });

/** An egg with a stand-in cloud that lists these calls. */
async function world(list: CallRecord[], rung: unknown = { ok: true, id: "live_out1" }) {
  const egg = await newEgg();
  const state = { list };
  const calls: { method: string; path: string; body: any }[] = [];
  const fetcher = (async (url: string, init: RequestInit) => {
    const path = new URL(url).pathname;
    calls.push({ method: init.method ?? "GET", path, body: init.body ? JSON.parse(String(init.body)) : null });
    const answer = path === "/calls" ? ((init.method ?? "GET") === "GET" ? { calls: state.list } : rung) : path === "/channels" ? { channels: [{ channel: "call", bot: "+6531234567", paired: true, code: null, codeExpiresAt: null, link: null }] } : { ok: true };
    return new Response(JSON.stringify(answer), { headers: { "content-type": "application/json" } });
  }) as unknown as typeof fetch;
  const s = new Services(egg, { driver: new FakeDriver([]), settings: base, keys: { cloudUrl: "https://cloud.test", cloudToken: "t" }, fetcher });
  const events: StreamEventBody[] = [];
  egg.stream.subscribe(({ seq: _seq, at: _at, ...ev }) => void events.push(ev as StreamEventBody));
  const booths = () => (events.filter((e) => e.type === "calls").at(-1) as { calls: { hatchling: string; channel: string; name: string }[] } | undefined)?.calls ?? [];
  return { s, state, calls, events, booths };
}

describe("voice time on a phone call", () => {
  it("goes in the ledger as voice, paid by the key, once however often it is read", async () => {
    const w = await world([record({})]);
    await w.s.phone.nudged({ type: "call" });
    await w.s.phone.callLog.refresh();
    expect(w.calls.filter((c) => c.path === "/calls")).toHaveLength(2);
    const report = w.s.spend.report("day");
    const voice = report.kinds.find((k) => k.id === "voice")!;
    expect(voice.seconds).toBe(90);
    expect(voice.tokens).toBe(800);
    expect(voice.cached).toBe(400);
    expect(voice.plan).toBe(0);
    // The seconds at the voice's price, and the helper's tokens at its model's list price.
    expect(voice.paid).toBeCloseTo(voicePrice(90, false) + (600 * 0.1 + 200 * 0.5 + 400 * 0.01) / 1e6, 9);
    expect(report.hatchlings.find((h) => h.id === "h_first")!.seconds).toBe(90);
  });

  it("is not counted while the call is still going, nor for a call nobody picked up", async () => {
    const w = await world([record({ state: "live", endedAt: null, seconds: 30, helper: null }), record({ id: "live_2", dir: "out", seconds: 0, helper: null, reason: "no answer" })]);
    await w.s.phone.callLog.refresh();
    expect(w.s.spend.report("day").total).toMatchObject({ seconds: 0, paid: 0 });
  });
});

describe("the booth during a phone call", () => {
  it("stands for as long as the owner is on the line, and goes a little after", async () => {
    const w = await world([record({ state: "live", endedAt: null })]);
    await w.s.phone.callLog.refresh();
    expect(w.booths()).toMatchObject([{ hatchling: "h_first", channel: "call", name: "You" }]);
    w.state.list = [record({})];
    await w.s.phone.callLog.refresh();
    // Still there for the moment after: it goes with the timer, not at once.
    expect(w.booths()).toHaveLength(1);
    w.s.phone.close();
  });

  it("is not shortened by the lines said during the call", async () => {
    const s = (await world([])).s;
    let now = Date.parse("2026-12-03T10:00:00Z");
    const emitted: unknown[] = [];
    const calls = new Calls({ egg: { stream: { emit: (e: unknown) => void emitted.push(e) } }, phone: s.phone } as unknown as Services, () => now);
    calls.phone({ name: calls.owner(), dir: "in" });
    calls.ownerLine("call", "in", "what is open?");
    now += CALL_MS.after + 60_000;
    calls.ownerLine("call", "out", "Two orders are open.");
    expect(calls.list()).toMatchObject([{ channel: "call", name: "You", text: "Two orders are open." }]);
    // The call ends: thirty seconds more, then no booth.
    calls.phone(null);
    expect(calls.list()).toHaveLength(1);
    now += CALL_MS.after + 1000;
    calls.phone(null);
    expect(calls.list()).toEqual([]);
    expect(CALL_LIMITS.ownerMs).toBeGreaterThan(CALL_MS.after);
    calls.close();
    s.phone.close();
  });

  it("is none for a call to a contact: that has the booth of its message", async () => {
    const w = await world([record({ who: "contact", name: "Ana", dir: "out", state: "live", endedAt: null })]);
    await w.s.phone.callLog.refresh();
    expect(w.booths()).toEqual([]);
  });
});

describe("a hatchling ringing the owner", () => {
  it("asks the worker with its line, and says what came of it", async () => {
    const w = await world([]);
    const h = w.s.egg.definition.hatchlings.h_first!;
    const tool = callTool(w.s, h);
    expect(await tool.handler({ text: "The report is ready." })).toBe("Ringing.");
    expect(w.calls.at(-1)).toEqual({ method: "POST", path: "/calls", body: { hatchling: "h_first", text: "The report is ready.", ...(h.name ? { by: h.name } : {}) } });
    expect(await tool.handler({})).toContain("text");
    const refused = await world([], { ok: false, error: "The owner has been rung three times today. Say it another way." });
    expect(await callTool(refused.s, h).handler({ text: "Again." })).toBe("The owner has been rung three times today. Say it another way.");
  });

  it("is a tool only once a phone is paired", async () => {
    const w = await world([]);
    expect(w.s.phone.callPaired).toBe(false);
    await w.s.phone.status();
    expect(w.s.phone.callPaired).toBe(true);
  });
});
