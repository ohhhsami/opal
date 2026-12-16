import { expect, it, vi } from "vitest";
import { LADDER, type LocalVoiceTurn } from "@egg/schema";
import { Services } from "../src/services.ts";
import { heardLine, spokenTurn } from "../src/voice/turn.ts";
import { voiceLine } from "../src/voice/quick.ts";
import { loadSettings } from "../src/config.ts";
import { appsChanged } from "../src/cloud/app-access.ts";
import { newEgg } from "./fixture.ts";

it("submits the thinker once, returns the screen answer in parallel, and records actual playback", async () => {
  const egg = await newEgg();
  const s = new Services(egg, { settings: { ...loadSettings(), agent: "fake", ears: "local", speaks: true }, keys: {} });
  const reply = { kind: "answer", text: "You’re on the Orders page." };
  s.keys.openai = "fixture";
  vi.spyOn(s, "fetcher").mockResolvedValue(Response.json({ status: "completed", output: [{ content: [{ type: "output_text", text: JSON.stringify(reply) }] }] }));
  const turn: LocalVoiceTurn = { receipt: "request-2", screen: "Surface: Orders; Waiting for you: Publish autumn issue", id: crypto.randomUUID(), thread: s.stage.thread, page: "p_home", record: "", focus: "" };
  const events: string[] = [];
  const off = egg.stream.subscribe(e => { if (e.type === "bubble" && e.bubble.voiceTurn === turn.id) events.push(e.bubble.who); });
  try {
    const started = vi.spyOn(s, "turn");
    const a = spokenTurn(s, turn, "Which page am I on?");
    const b = spokenTurn(s, turn, "Which page am I on?");
    expect(started).toHaveBeenCalledTimes(1);
    expect(await b).toEqual({ line: null });
    expect(await a).toEqual({ line: reply, revision: expect.any(Number) });
    const input = JSON.parse(String(vi.mocked(s.fetcher).mock.calls[0]?.[1]?.body)).input;
    expect(JSON.parse(input)).toMatchObject({ visible: turn.screen, receiptAlreadySpoken: "On it." });
    heardLine(s, turn.id);
    heardLine(s, turn.id);
    expect(egg.stream.since(0).filter(e => e.type === "voice.heard")).toHaveLength(1);
    await vi.waitFor(() => expect(events).toContain("hatchling"), { timeout: 10000 });
    expect(events.filter(w => w === "user")).toHaveLength(1);
    expect(s.stage.snapshot().bubbles.find(b => b.who === "user")).toMatchObject({ spokenReply: reply, receipt: "request-2" });
    expect(egg.stream.since(0).some(e => e.type === "run" && e.voiceTurn === turn.id)).toBe(true);
  } finally { off(); await s.stop(); }
});
it("discards a spoken Gmail answer generated for an earlier sign-in", async () => {
  const queued = Promise.withResolvers<Response>();
  const s = new Services(await newEgg(false), { settings: { ...loadSettings(), agent: "fake", ears: "local", speaks: true }, keys: {} });
  s.keys.openai = "fixture";
  const fetcher = vi.spyOn(s, "fetcher").mockReturnValue(queued.promise);
  vi.spyOn(s, "turn").mockResolvedValue(undefined);
  let at = "first";
  vi.spyOn(s.logins, "view").mockImplementation(async () => ({ cloud: true, open: null, logins: [{ site: "mail.google.com", domains: [], at }] }));
  const turn = { id: crypto.randomUUID(), thread: s.stage.thread, page: "", record: "", focus: "" };
  try {
    const reply = spokenTurn(s, turn, "Is Gmail connected?");
    await vi.waitFor(() => expect(fetcher).toHaveBeenCalled());
    expect(String(fetcher.mock.calls[0]?.[1]?.body)).toContain("Sign-in version: first");
    at = "replacement";
    appsChanged(s);
    const line = { kind: "answer", text: "The old account is connected." };
    queued.resolve(Response.json({ status: "completed", output: [{ content: [{ type: "output_text", text: JSON.stringify(line) }] }] }));
    expect(await reply).toEqual({ line: null });
    expect(s.egg.db.meta("voice:turn:" + turn.id)).toBe("submitted");
  } finally { await s.stop(); }
});
it("speaks the model's own words and drops unusable replies", () => {
  for (const kind of ["answer", "interim"]) {
    const line = { kind, text: "Friday was your original pick." };
    expect(voiceLine(JSON.stringify(line))).toEqual(line);
  }
  for (const raw of ["PAGE", "TOPIC Friday", "null", "{}", '{"kind":"answer","text":" "}']) expect(voiceLine(raw)).toBeNull();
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
    s.stage.bubble("user", "The review is on Friday.");
    s.stage.bubble("hatchling", "Friday at three.");
    s.stage.bubble("user", "Actually, make that Monday.");
    s.stage.bubble("hatchling", "Other conversation", { talk: s.talks.helper("h_other") });
    const a = spokenTurn(s, turn, "What day did we settle on?");
    await vi.waitFor(() => expect(s.stage.snapshot().bubbles.some(b => b.who === "hatchling" && b.voiceTurn === turn.id)).toBe(true), { timeout: 10000 });
    expect(fetcher.mock.calls[0][0]).toBe("https://api.openai.com/v1/responses");
    const body = JSON.parse(fetcher.mock.calls[0][1].body);
    expect(body).toMatchObject({ model: LADDER.openai.low, reasoning: { effort: "low" }, store: false });
    expect(body.tools).toBeUndefined();
    expect(JSON.parse(body.input)).toMatchObject({
      history: [{ text: "The review is on Friday." }, { text: "Friday at three." }, { text: "Actually, make that Monday." }],
      visible: { page: "Orders" }, transcript: "What day did we settle on?",
    });
    queued.resolve(Response.json({ status: "completed", output: [{ content: [{ type: "output_text", text: JSON.stringify({ kind: "answer", text: "Monday, after you moved it from Friday." }) }] }], usage: { input_tokens: 10, output_tokens: 5 } }));
    expect((await a).line).toEqual({ kind: "answer", text: "Monday, after you moved it from Friday." });
    const b = { ...turn, id: crypto.randomUUID() };
    expect(await spokenTurn(s, b, "Any deadlines next week?")).toEqual({ line: null });
    await vi.waitFor(() => expect(s.stage.snapshot().bubbles.some(x => x.who === "hatchling" && x.voiceTurn === b.id)).toBe(true), { timeout: 10000 });
  } finally { await s.stop(); }
});

it("uses the helper's recent talk and played words on the light Claude path", async () => {
  const egg = await newEgg();
  const s = new Services(egg, { settings: { ...loadSettings(), agent: "claude" }, keys: {} });
  const line = { kind: "answer" as const, text: "We picked the fern." };
  const drive = vi.spyOn(s.driver, "drive").mockResolvedValue({ ok: true, text: JSON.stringify(line), tokens: 12 });
  const talk = s.talks.helper("h_garden");
  const turn = { id: crypto.randomUUID(), thread: s.stage.thread, page: "", record: "", focus: "" };
  try {
    s.stage.bubble("user", "Keep this thread private.");
    for (let i = 0; i < 12; i++) s.stage.bubble("hatchling", "Earlier " + i, { talk });
    const previous = crypto.randomUUID();
    egg.db.setMeta("voice:heard:" + previous, JSON.stringify(line));
    s.stage.bubble("user", "Which plant?", { talk, voiceTurn: previous });
    for (let i = 0; i < 15; i++) s.stage.bubble("hatchling", "Unrelated invoice review " + i, { talk, source: "review" });
    const thinker = vi.spyOn(s, "turn").mockResolvedValue(undefined);
    s.settings.ears = "local";
    expect(await spokenTurn(s, turn, "Which one again?", "h_garden")).toEqual({ line, revision: expect.any(Number) });
    expect(thinker.mock.calls[0]?.[2]).toContain(line.text);
    const call = drive.mock.calls[0]![0];
    expect(call).toMatchObject({ model: LADDER.claude.low, effort: "low", textOnly: true, tools: [] });
    const input = JSON.parse(call.prompt);
    expect(input.history).toHaveLength(12);
    expect(input.history.at(-1)).toMatchObject({ text: "Which plant?", spokenReply: line.text });
    expect(call.prompt).not.toContain("Keep this thread private");
    expect(call.prompt).not.toContain("invoice review");
  } finally { await s.stop(); }
});

it("answers the same spoken question on two distinct turns and accepts a retry only once", async () => {
  const egg = await newEgg();
  const s = new Services(egg, { settings: { ...loadSettings(), agent: "fake", ears: "local", speaks: true }, keys: {} });
  s.keys.openai = "fixture";
  const line = {kind:"answer",text:"The review is on Monday."};
  const fetcher = vi.spyOn(s,"fetcher").mockImplementation(async () => Response.json({
    status:"completed", output:[{content:[{type:"output_text",text:"```json\n" + JSON.stringify(line) + "\n```"}]}]
  }));
  const turns = Array.from({length:2}, () => ({ id:crypto.randomUUID(),thread:s.stage.thread,screen:"Studio",page:"",record:"",focus:"",receipt:"neutral-v2" as const }));
  try {
    for (const turn of turns) {
      const submit = () => spokenTurn(s,turn,"What day is the review?");
      expect((await submit()).line).toEqual(line);
      await vi.waitFor(() => expect(s.stage.snapshot().bubbles.some(b => b.who === "user" && b.voiceTurn === turn.id)).toBe(true));
      expect((await submit()).line).toBeNull();
    }
    expect(fetcher).toHaveBeenCalledTimes(2);
  } finally { await s.stop(); }
});

it.each(["openai", "claude"])("sends reads straight to the thinker and gives %s quick speech current connection facts for status questions", async provider => {
  const s = new Services(await newEgg(false), { settings: { ...loadSettings(), agent: "claude", ears: "local", speaks: true }, keys: {} });
  try {
    if (provider === "openai") s.keys.openai = "fixture";
    const login = { site: "mail.google.com", domains: ["google.com"], at: "first" };
    const status = { cloud: true, open: null, failed: null, logins: [login] };
    const view = vi.spyOn(s.logins, "view").mockResolvedValue(status);
    const drive = vi.spyOn(s.driver, "drive").mockResolvedValue({ ok: true, text: "null", tokens: 1 });
    const fetch = vi.spyOn(s, "fetcher").mockImplementation(async () => Response.json({ status: "completed", output: [] }));
    const thinker = vi.spyOn(s, "turn").mockResolvedValue(undefined);
    const turn = () => ({ id: crypto.randomUUID(), thread: s.stage.thread, page: "", record: "", focus: "" });
    const input = (i: number) => JSON.parse(provider === "openai" ? JSON.parse(String(fetch.mock.calls[i][1]?.body)).input : drive.mock.calls[i][0].prompt).appFacts;
    for (const request of ["Can you check my Gmail?", "Check email"]) {
      expect((await spokenTurn(s, turn(), request)).line).toBeNull();
      expect(thinker.mock.calls.at(-1)?.[0]).toBe(request);
    }
    expect(drive).not.toHaveBeenCalled();
    expect(fetch).not.toHaveBeenCalled();
    await spokenTurn(s, turn(), "Is Gmail connected?");
    expect(input(0)).toContain("Gmail is connected through a saved website sign-in");
    view.mockResolvedValue({ ...status, logins: [] });
    await spokenTurn(s, turn(), "How about now?");
    expect(input(1)).toContain("No current connection in Apps for Gmail");
    view.mockResolvedValue({ ...status, logins: [{ ...login, at: "second" }] });
    await spokenTurn(s, turn(), "Check again");
    expect(input(2)).toContain("Sign-in version: second");
    expect(thinker).toHaveBeenCalledTimes(5);
  } finally { await s.stop(); await s.egg.close(); }
});
