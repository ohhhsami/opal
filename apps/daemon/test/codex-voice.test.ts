import { afterEach, describe, expect, it, vi } from "vitest";
import type { AppStatus } from "@egg/schema";
import type { VoiceApps } from "../src/voice/codex-apps.ts";

type Notice = (method: string, params: unknown) => void;
type Answer = (method: string, params: unknown) => Promise<unknown>;

/** A Codex app server that starts live voice and hands back an SDP answer. */
const fake = vi.hoisted(() => {
  const state = { requests: [] as { method: string; params: unknown }[], notice: null as Notice | null, answer: null as Answer | null, closed: false, refuse: "" };
  const rpc = {
    get closed() { return state.closed; },
    onNotice(fn: Notice) { state.notice = fn; },
    onRequest(fn: Answer) { state.answer = fn; },
    onEnd() {},
    close() { state.closed = true; },
    async request(method: string, params: unknown) {
      state.requests.push({ method, params });
      if (method === "thread/start") return { thread: { id: "t1" } };
      if (method === "thread/realtime/start") queueMicrotask(() => state.refuse
        ? state.notice?.("thread/realtime/error", { threadId: "t1", message: state.refuse })
        : state.notice?.("thread/realtime/sdp", { threadId: "t1", sdp: "answer-sdp" }));
      return {};
    },
  };
  return { state, rpc };
});
vi.mock("../src/runs/codex-rpc.ts", () => ({ openCodexRpc: async () => fake.rpc }));

const { codexVoicePoll, codexVoiceText, codexVoices, dynamicTool, heardOf, startCodexVoice, stopCodexVoice } = await import("../src/voice/codex-voice.ts");
const { realtimeAnswer } = await import("../src/runs/codex-live.ts");
const { liveProbeOffer } = await import("../src/runs/codex-live-offer.ts");

const start = (options: VoiceApps = {}) => startCodexVoice({ command: ["codex"], sdp: "offer", prompt: "Be brief.", drawer: "Draw.", tools: [{ name: "add_card", description: "Adds a card", parameters: { type: "object" } }], resume: [{ role: "user", text: " hi " }], cwd: "/w", ...options });

afterEach(() => { fake.state.requests = []; fake.state.closed = false; fake.state.refuse = ""; });

describe("live voice through Codex", () => {
  it("opens with the page's offer, the drawer's rules and tools, and the recent turns", async () => {
    const s = await start();
    expect(s).toEqual({ sdp: "answer-sdp", sessionId: expect.any(String), via: "codex", calls: `/api/voice/codex/${s.sessionId}` });
    const [thread, realtime] = fake.state.requests;
    expect(thread).toMatchObject({ method: "thread/start", params: { developerInstructions: "Draw.", dynamicTools: [{ type: "function", name: "add_card", description: "Adds a card", inputSchema: { type: "object" } }], sandbox: "read-only", approvalPolicy: "never" } });
    expect(realtime).toMatchObject({ method: "thread/realtime/start", params: { threadId: "t1", outputModality: "audio", transport: { type: "webrtc", sdp: "offer" }, prompt: "Be brief.", initialItems: [{ role: "user", text: "hi" }] } });
    stopCodexVoice(s.sessionId);
  });

  it("says why when Codex will not start voice", async () => {
    fake.state.refuse = "realtime conversation requires API key auth. Sign in.";
    await expect(start()).rejects.toThrow("Voice did not start: realtime conversation requires API key auth");
    expect(codexVoices()).toBe(0);
  });

  it("holds a tool call until the page answers it, and passes on what was heard", async () => {
    const s = await start();
    const reply = fake.state.answer!("item/tool/call", { callId: "c1", tool: "add_card", arguments: { kind: "note" }, threadId: "t1", turnId: "u1" });
    fake.state.notice!("thread/realtime/transcript/delta", { threadId: "t1", role: "user", delta: "a list" });
    expect(await codexVoicePoll(s.sessionId, [], 10)).toEqual({ calls: [{ id: "c1", name: "add_card", args: { kind: "note" } }], heard: [{ type: "user", delta: "a list" }] });
    await codexVoicePoll(s.sessionId, [{ id: "c1", result: { id: "card_1" } }], 10);
    expect(await reply).toEqual({ contentItems: [{ type: "inputText", text: '{"id":"card_1"}' }], success: true });
    stopCodexVoice(s.sessionId);
  });

  it("refuses anything but tool calls, and ends open calls when it stops", async () => {
    const s = await start();
    await expect(fake.state.answer!("item/commandExecution/requestApproval", {})).rejects.toThrow();
    const reply = fake.state.answer!("item/tool/call", { callId: "c2", tool: "undo", arguments: {} });
    stopCodexVoice(s.sessionId);
    expect(await reply).toMatchObject({ success: false });
    expect(await codexVoicePoll(s.sessionId)).toEqual({ calls: [], heard: [], closed: true });
    expect(fake.state.requests.at(-1)).toEqual({ method: "thread/realtime/stop", params: { threadId: "t1" } });
  });

  it("sends typed words, notes and lines to say", async () => {
    const s = await start();
    await codexVoiceText(s.sessionId, { role: "user", text: "make a list" });
    await codexVoiceText(s.sessionId, { role: "developer", text: "On screen: a list." });
    await codexVoiceText(s.sessionId, { role: "speech", text: "Done." });
    expect(fake.state.requests.slice(-3)).toEqual([
      { method: "thread/realtime/appendText", params: { threadId: "t1", text: "make a list", role: "user" } },
      { method: "thread/realtime/appendText", params: { threadId: "t1", text: "On screen: a list.", role: "developer" } },
      { method: "thread/realtime/appendSpeech", params: { threadId: "t1", text: "Done." } },
    ]);
    stopCodexVoice(s.sessionId);
    expect(await codexVoiceText(s.sessionId, { role: "user", text: "late" })).toBe(false);
  });

  it("updates both Codex contexts and replaces an old poll result while keeping the pending work", async () => {
    const before = { revision: 1, connectedApps: ["Gmail"], facts: "Original Gmail.", sitesChecked: true, catalogChecked: true };
    const after = { ...before, revision: 3, facts: "Replacement Gmail." };
    let publish!: (value: AppStatus) => void;
    const unwatch = vi.fn();
    const opening = start({ apps: before, watchApps: cb => { publish = cb; return unwatch; } });
    publish({ ...before, revision: 2, facts: "Removed Gmail.", connectedApps: [] });
    const s = await opening;
    expect(fake.state.requests.at(-2)).toMatchObject({
      method: "thread/realtime/appendText", params: { text: expect.stringContaining("Removed Gmail.") },
    });
    const pending = fake.state.answer!("item/tool/call", { callId: "check", tool: "ask_thinker", arguments: {}, threadId: "t1", turnId: "u1" });
    await codexVoicePoll(s.sessionId, [], 1);
    publish(after);
    publish(before);
    expect(fake.state.requests.slice(-2)).toEqual([
      { method: "thread/realtime/appendText", params: { threadId: "t1", text: expect.stringContaining(after.facts), role: "developer" } },
      { method: "thread/inject_items", params: { threadId: "t1", items: [{ type: "message", role: "developer", content: [{ type: "input_text", text: expect.stringContaining(after.facts) }] }] } },
    ]);
    await codexVoicePoll(s.sessionId, [{ id: "check", result: { ...before, pending: true, operation: "work" } }], 1);
    const reply = await pending as { contentItems: { text: string }[] };
    expect(JSON.parse(reply.contentItems[0]!.text)).toEqual({ ...after, pending: true, operation: "work" });
    stopCodexVoice(s.sessionId);
    expect(unwatch).toHaveBeenCalledOnce();
  });

  it("maps a page tool and a transcript line", () => {
    expect(dynamicTool({ name: "n", description: "d", parameters: { a: 1 } })).toEqual({ type: "function", name: "n", description: "d", inputSchema: { a: 1 } });
    expect(heardOf({ role: "assistant", delta: "ok" })).toEqual({ type: "assistant", delta: "ok" });
    expect(heardOf({ role: "user", delta: "" })).toBeNull();
  });
});

describe("whether the ChatGPT sign-in opens live voice", () => {
  const notices = () => { let fn: Notice = () => {}; return { rpc: { onNotice: (f: Notice) => { fn = f; } }, say: (m: string, p: unknown) => fn(m, p) }; };

  it("is yes once the session starts and stays up", async () => {
    const n = notices();
    const answer = realtimeAnswer(n.rpc, () => "t1", 100, 5);
    n.say("thread/realtime/started", { threadId: "t1" });
    expect(await answer).toBe(true);
  });

  it("is yes on Codex's WebRTC answer", async () => {
    const n = notices();
    const answer = realtimeAnswer(n.rpc, () => "t1", 100, 5);
    n.say("thread/realtime/sdp", { threadId: "t1", sdp: "answer-sdp" });
    expect(await answer).toBe(true);
  });

  it("asks with a browser-shaped WebRTC offer, new each time", () => {
    const offer = liveProbeOffer();
    expect(offer.endsWith("\r\n")).toBe(true);
    expect(offer).toMatch(/^v=0\r\n/);
    expect(offer).toContain("m=audio 9 UDP/TLS/RTP/SAVPF 111\r\n");
    expect(offer).toContain("a=rtpmap:111 opus/48000/2");
    expect(offer).toContain("m=application 9 UDP/DTLS/SCTP webrtc-datachannel");
    expect(offer).toMatch(/a=fingerprint:sha-256 ([0-9A-F]{2}:){31}[0-9A-F]{2}\r\n/);
    expect(offer.match(/a=ice-pwd:\S{24}\r\n/g)).toHaveLength(2);
    expect(liveProbeOffer()).not.toBe(offer);
  });

  it("is no on an error, even one just after it started", async () => {
    const n = notices();
    const answer = realtimeAnswer(n.rpc, () => "t1", 100, 20);
    n.say("thread/realtime/error", { threadId: "other", message: "x" });
    n.say("thread/realtime/started", { threadId: "t1" });
    n.say("thread/realtime/error", { threadId: "t1", message: "requires API key auth" });
    expect(await answer).toBe(false);
  });

  it("is no when nothing comes", async () => {
    expect(await realtimeAnswer(notices().rpc, () => "t1", 10, 5)).toBe(false);
  });
});
