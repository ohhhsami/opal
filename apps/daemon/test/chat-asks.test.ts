// A change waiting for a yes on this Mac is also asked in the owner's main channel (plan/23-channels.md).
import { describe, expect, it } from "vitest";
import { askFor, optionsFor } from "../src/cloud/chat-asks.ts";
import { FakeDriver } from "../src/runs/fake.ts";
import { Services } from "../src/services.ts";
import { newEgg } from "./fixture.ts";

const base = { egg: "Test", agent: "fake" as const, ears: "live" as const, models: { voice: "", drawer: "", thinker: null, helper: null, judge: "", hear: "" }, sandbox: false };
const settled = () => new Promise((resolve) => setTimeout(resolve, 20));

/** An egg with a stand-in cloud that holds `answers` until they are taken. */
async function world(on = true, answers: unknown[] = []) {
  const egg = await newEgg(false);
  const calls: { method: string; path: string; body: any }[] = [];
  const fetcher = (async (url: string, init: RequestInit) => {
    const path = new URL(url).pathname;
    calls.push({ method: init.method ?? "GET", path, body: init.body ? JSON.parse(String(init.body)) : null });
    const body = path === "/channels/ask" ? { sent: true } : path === "/channels/answers" ? { answers: answers.splice(0) } : path === "/channels" ? { channels: [], main: "telegram" } : { ok: true };
    return new Response(JSON.stringify(body), { headers: { "content-type": "application/json" } });
  }) as unknown as typeof fetch;
  const s = new Services(egg, { driver: new FakeDriver(), settings: { ...base, ...(on ? { phone: { on: true, reads: [] } } : {}) }, keys: { cloudUrl: "https://cloud.test", cloudToken: "t" }, fetcher });
  const ask = () => s.proposals.create({ hatchling: "h_first", kind: "question", title: "Go on?", why: "It removes three records", payload: {} });
  const chat = () => calls.filter((c) => c.path.startsWith("/channels")).map((c) => `${c.method} ${c.path}`);
  return { s, calls, ask, chat, answers };
}

describe("what waits here, asked in the chat", () => {
  it("numbers Always only where the app offers it", () => {
    const p = { id: "pr_1", at: "", hatchling: "h_first", kind: "data-ops" as const, title: "Remove 3 records", why: "", payload: { asks: ["record.delete"] }, status: "waiting" as const };
    expect(optionsFor(p)).toEqual(["Accept", "Always", "Decline"]);
    expect(optionsFor({ ...p, payload: {} })).toEqual(["Accept", "Decline"]);
    expect(askFor({ ...p, why: "They are duplicates" }, "Pip")).toEqual({ id: "pr_1", title: "Remove 3 records", text: "Pip asks: Remove 3 records\nThey are duplicates", options: ["Accept", "Always", "Decline"], link: true });
  });

  it("sends a waiting change to the chat, and takes it back when it is answered here", async () => {
    const w = await world();
    const p = w.ask();
    await settled();
    expect(w.chat()).toEqual(["POST /channels/ask"]);
    expect(w.calls[0]!.body).toMatchObject({ id: p.id, title: "Go on?", text: expect.stringMatching(/^Opal asks:/), options: ["Accept", "Decline"] });
    // The card names this Mac, so only this Mac takes its answer.
    expect(w.calls[0]!.body.mac).toBe(w.s.phone.mac());
    expect(w.s.phone.mac()).toMatch(/^[0-9a-f-]{36}$/);
    await w.s.proposals.decide(p.id, true);
    await settled();
    expect(w.chat()).toEqual(["POST /channels/ask", `DELETE /channels/ask/${p.id}`]);
  });

  it("sends nothing with no channel connected", async () => {
    const w = await world(false);
    w.ask();
    await settled();
    expect(w.chat()).toEqual([]);
  });

  it("decides it by the number sent back", async () => {
    const w = await world();
    const p = w.ask();
    await settled();
    w.answers.push({ id: p.id, option: 1, remark: "not this week" }, { id: "pr_gone", option: 0, remark: "" });
    await w.s.phone.nudged({ type: "answer" });
    expect(w.s.proposals.get(p.id)!.status).toBe("declined");
    expect(w.calls.find((c) => c.path === "/channels/answers")!.body).toEqual({ mac: w.s.phone.mac() });
  });

  it("says so in the chat when the answer cannot go in", async () => {
    const w = await world();
    const p = w.ask();
    await w.s.proposals.decide(p.id, true);
    await settled();
    w.answers.push({ id: p.id, option: 1, remark: "" });
    await w.s.phone.nudged({ type: "answer" });
    const said = w.calls.find((c) => c.path === "/channels/telegram/say");
    expect(said?.body.text).toBe("Go on?: Already accepted");
  });
});
