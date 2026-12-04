import { expect, it, vi } from "vitest";
import type { LocalVoiceTurn } from "@egg/schema";
import { Services } from "../src/services.ts";
import { heardLine, spokenTurn } from "../src/voice/turn.ts";
import { voiceLine } from "../src/voice/quick.ts";
import { loadSettings } from "../src/config.ts";
import { newEgg } from "./fixture.ts";

it("submits the thinker once, returns the screen answer in parallel, and records actual playback", async () => {
  const egg = await newEgg();
  const s = new Services(egg, { settings: { ...loadSettings(), agent: "fake", ears: "local", speaks: true }, keys: {} });
  const turn: LocalVoiceTurn = { id: crypto.randomUUID(), thread: s.stage.thread, page: "p_home", record: "", focus: "" };
  const events: string[] = [];
  const off = egg.stream.subscribe(e => { if (e.type === "bubble" && e.bubble.voiceTurn === turn.id) events.push(e.bubble.who); });
  try {
    const started = vi.spyOn(s, "turn");
    const a = spokenTurn(s, turn, "Which page am I on?");
    const b = spokenTurn(s, turn, "Which page am I on?");
    expect(started).toHaveBeenCalledTimes(1);
    expect(await b).toEqual({ line: null });
    expect(await a).toEqual({ line: { kind: "answer", text: "Orders" } });
    heardLine(s, turn.id);
    heardLine(s, turn.id);
    expect(egg.stream.since(0).filter(e => e.type === "voice.heard")).toHaveLength(1);
    await vi.waitFor(() => expect(events).toContain("hatchling"), { timeout: 10000 });
    expect(events.filter(w => w === "user")).toHaveLength(1);
    expect(s.stage.snapshot().bubbles.find(b => b.who === "user")).toMatchObject({ spokenReply: { kind: "answer", text: "Orders" } });
    expect(egg.stream.since(0).some(e => e.type === "run" && e.voiceTurn === turn.id)).toBe(true);
  } finally { off(); await s.stop(); }
});
it("a direct answer only comes from captured labels; a task can only get an interim line", () => {
  const facts = { page: "Orders", focus: "", record: "" };
  expect(voiceLine("PAGE", facts)?.text).toBe("Orders");
  expect(voiceLine("FOCUS", facts)).toBeNull();
  expect(voiceLine("Finished the update.", facts)).toBeNull();
  expect(voiceLine("TOPIC Friday’s review", facts)).toEqual({ kind: "interim", text: "Let me check Friday’s review." });
});
it("dispatches a tool-free, low-effort request alongside the thinker and falls back on a refused request", async () => {
  const egg = await newEgg();
  const queued = Promise.withResolvers<Response>();
  const fetcher = vi.fn().mockReturnValueOnce(queued.promise).mockResolvedValueOnce(new Response("", { status: 429 }));
  const s = new Services(egg, { settings: { ...loadSettings(), agent: "fake", ears: "local", speaks: true }, keys: {}, fetcher });
  // Attach the test key after the services are created, so the separate judge stays off.
  s.keys.openai = "fixture";
  const turn = { id: crypto.randomUUID(), thread: s.stage.thread, page: "p_home", record: "", focus: "" };
  try {
    const a = spokenTurn(s, turn, "Check Friday's review");
    await vi.waitFor(() => expect(s.stage.snapshot().bubbles.some(b => b.who === "hatchling" && b.voiceTurn === turn.id)).toBe(true), { timeout: 10000 });
    expect(fetcher.mock.calls[0][0]).toBe("https://api.openai.com/v1/responses");
    const body = JSON.parse(fetcher.mock.calls[0][1].body);
    expect(body).toMatchObject({ reasoning: { effort: "low" }, store: false });
    expect(body.tools).toBeUndefined();
    expect(body.input).toContain("Friday");
    queued.resolve(Response.json({ status: "completed", output: [{ content: [{ type: "output_text", text: "TOPIC Friday’s review" }] }], usage: { input_tokens: 10, output_tokens: 5 } }));
    expect((await a).line?.kind).toBe("interim");
    const b = { ...turn, id: crypto.randomUUID() };
    expect(await spokenTurn(s, b, "Any deadlines next week?")).toEqual({ line: null });
    await vi.waitFor(() => expect(s.stage.snapshot().bubbles.some(x => x.who === "hatchling" && x.voiceTurn === b.id)).toBe(true), { timeout: 10000 });
  } finally { await s.stop(); }
});
