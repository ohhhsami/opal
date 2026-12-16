import { afterEach, describe, expect, it, vi } from "vitest";
import type { AppStatus } from "@egg/schema";
import type { VoiceEvent } from "../src/contract.ts";
import { connectGptLive, type ClientDelegation, type GptLiveDeps, type GptLiveOptions } from "../src/gpt-live.ts";
import { PAGE_TOOLS } from "../src/tools.ts";

type Sent = { type: string; event_id?: string; [key: string]: unknown };
type Fn = (event: { data?: unknown }) => void;

class Emitter {
  listeners = new Map<string, Fn[]>();
  addEventListener(type: string, fn: Fn) {
    this.listeners.set(type, [...(this.listeners.get(type) ?? []), fn]);
  }
  fire(type: string, event: { data?: unknown; streams?: unknown[] } = {}) {
    for (const fn of this.listeners.get(type) ?? []) fn(event);
  }
}

class FakeChannel extends Emitter {
  readyState = "open";
  sent: Sent[] = [];
  label: string;
  constructor(label: string) {
    super();
    this.label = label;
  }
  send(data: string) {
    const event = JSON.parse(data) as Sent;
    this.sent.push(event);
    if (event.type === "session.close") queueMicrotask(() => this.receive({ type: "session.closed", reason: "close_requested", usage: { seconds: 3 } }));
  }
  close() {
    this.readyState = "closed";
  }
  receive(event: object) {
    this.fire("message", { data: JSON.stringify(event) });
  }
  types() {
    return this.sent.map((e) => e.type);
  }
}

function world(options: { refuse?: boolean; apps?: AppStatus } = {}) {
  const steps: string[] = [];
  const peers: FakePeer[] = [];
  const posts: { url: string; method: string; body: { sdp: string; resume?: { role: string; text: string }[] } }[] = [];
  const tracks = [{ enabled: true, stopped: false, stop() { this.stopped = true; } }];

  class FakePeer extends Emitter {
    connectionState = "new";
    iceGatheringState = "complete";
    localDescription: { sdp: string } | null = null;
    channel!: FakeChannel;
    added: unknown[] = [];
    answer: { type: string; sdp: string } | null = null;
    closed = false;
    constructor() {
      super();
      peers.push(this);
    }
    addTrack(track: unknown) {
      this.added.push(track);
    }
    createDataChannel(label: string) {
      steps.push("channel");
      this.channel = new FakeChannel(label);
      return this.channel;
    }
    async createOffer() {
      steps.push("offer");
      return { type: "offer", sdp: `offer-${peers.length}` };
    }
    async setLocalDescription(d: { sdp?: string }) {
      this.localDescription = { sdp: d.sdp! };
    }
    async setRemoteDescription(d: { type: "answer"; sdp: string }) {
      this.answer = d;
      queueMicrotask(() => this.channel.receive({ type: "session.started", session: { id: `live_${peers.length}` } }));
    }
    close() {
      this.closed = true;
    }
  }

  const deps: GptLiveDeps = {
    RTCPeerConnection: FakePeer,
    getUserMedia: async () => ({ getTracks: () => tracks }),
    fetch: async (url, init) => {
      steps.push("post");
      posts.push({ url, method: init.method, body: JSON.parse(init.body) });
      if (options.refuse) return { ok: false, status: 503, json: async () => ({}) };
      return { ok: true, status: 201, json: async () => ({ sdp: "answer-sdp", sessionId: `live_${peers.length}`, apps: options.apps }) };
    },
    playRemote: () => async (fadeMs) => { steps.push(fadeMs ? `fade ${fadeMs}` : "stop audio"); },
    sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
    now: () => Date.now(),
  };
  const events: VoiceEvent[] = [];
  const calls: { name: string; args: unknown }[] = [];
  const connect = (extra: Partial<GptLiveOptions> = {}) =>
    connectGptLive(
      {
        sessionUrl: "/api/voice/session",
        onEvent: (e) => events.push(e),
        onToolCall: async (name, args) => {
          calls.push({ name, args });
          return { id: `card_${calls.length}` };
        },
        ...extra,
      },
      deps,
    );
  return { steps, peers, posts, tracks, events, calls, connect, channel: () => peers.at(-1)!.channel };
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
const first: AppStatus = { revision: 1, facts: "Gmail original sign-in.", connectedApps: ["Gmail"], sitesChecked: true, catalogChecked: true };
const removed = { ...first, revision: 2, facts: "Gmail removed.", connectedApps: [] };
const replacement = { ...first, revision: 3, facts: "Gmail replacement sign-in." };
const call = (call_id: string, name: string, args: object, delegation_id = "del_1") => ({
  type: "response.event",
  delegation_id,
  event: { type: "response.output_item.done", item: { type: "function_call", call_id, name, arguments: JSON.stringify(args) } },
});
const completed = (delegation_id = "del_1") => ({ type: "response.event", delegation_id, event: { type: "response.completed", response: { output: [] } } });

afterEach(() => vi.useRealTimers());

describe("GPT-Live engine", () => {
  it("posts the offer to the session route and waits for session.started", async () => {
    const w = world();
    await w.connect();
    expect(w.posts).toEqual([{ url: "/api/voice/session", method: "POST", body: { sdp: "offer-1" } }]);
    expect(w.steps).toEqual(["channel", "offer", "post"]);
    expect(w.channel().label).toBe("oai-events");
    expect(w.peers[0]!.added).toEqual(w.tracks);
    expect(w.peers[0]!.answer).toEqual({ type: "answer", sdp: "answer-sdp" });
    expect(w.events).toEqual([
      { type: "status", status: "connecting" },
      { type: "status", status: "live", sessionId: "live_1" },
    ]);
    expect(w.channel().sent).toEqual([]);
  });

  it("fails cleanly when the daemon refuses", async () => {
    const w = world({ refuse: true });
    await expect(w.connect()).rejects.toThrow("voice session refused (503)");
    expect(w.tracks[0]!.stopped).toBe(true);
    expect(w.peers[0]!.closed).toBe(true);
    expect(w.events.at(-1)).toEqual({ type: "status", status: "closed", reason: "failed" });
  });

  it("cancels automatic speech before the drawer runs, returns its output, then resumes", async () => {
    const w = world();
    await w.connect();
    w.channel().receive({ type: "session.delegation.created", delegation: { id: "del_1", type: "delegation", target: "responses", response_id: "resp_1" } });
    expect(w.channel().types()).toEqual(["session.thinking.append"]);
    w.channel().receive(call("call_1", "add_card", { kind: "note" }));
    w.channel().receive(completed());
    await settle();
    expect(w.calls).toEqual([{ name: "add_card", args: { kind: "note" } }]);
    expect(w.channel().sent).toEqual([
      { type: "session.thinking.append", event_id: expect.any(String), delegation_id: null, content: "" },
      { type: "response.item.create", event_id: expect.any(String), item: { type: "function_call_output", call_id: "call_1", output: '{"id":"card_1"}' } },
      { type: "response.create", event_id: expect.any(String) },
    ]);
    expect(w.events.filter((e) => e.type === "tool")).toEqual([
      { type: "tool", phase: "start", id: "call_1", name: "add_card", args: { kind: "note" } },
      { type: "tool", phase: "done", id: "call_1", name: "add_card", result: { id: "card_1" } },
    ]);
  });

  it("delivers current Apps facts to the orb and answers an access check during pending work", async () => {
    const w = world();
    const facts = "Gmail is connected through a saved website sign-in.";
    const session = await w.connect({ onToolCall: async name => name === "app_status" ? { facts } : { pending: true, facts, operation: "run1" } });
    const remote = { enabled: true, stop() {} };
    w.peers[0]!.fire("track", { streams: [{ getTracks: () => [remote] }] });
    w.channel().receive(call("work", "ask_thinker", { task: "My latest Gmail" }));
    w.channel().receive(completed());
    await settle();
    expect(remote.enabled).toBe(true);
    expect(w.channel().types()).toEqual(["session.thinking.append", "response.item.create"]);
    expect(w.channel().sent[0]).toMatchObject({ type: "session.thinking.append", content: expect.stringContaining(facts) });
    w.channel().receive(call("recheck", "app_status", { name: "Gmail" }, "d2"));
    w.channel().receive(completed("d2"));
    await settle();
    expect(remote.enabled).toBe(true);
    expect(w.channel().types().at(-1)).toBe("response.create");
    w.channel().receive({ type: "session.output_transcript.delta", delta: facts });
    expect(w.events.at(-1)).toMatchObject({ type: "assistant", delta: facts });
    await session.close();
  });

  it("signals pending work once when saved Gmail is unchanged, then rechecks access without another lookup", async () => {
    const w = world({ apps: first });
    const tools: string[] = [];
    const session = await w.connect({ onToolCall: async name => {
      tools.push(name);
      return name === "app_status" ? first : { ...first, pending: true, operation: "run1" };
    } });
    const read = call("read", "ask_thinker", { task: "check email" });
    w.channel().receive(read);
    w.channel().receive(read);
    w.channel().receive(completed());
    await settle();
    expect(w.channel().types()).toEqual(["session.thinking.append", "response.item.create"]);
    expect(w.channel().sent[0]!.content).toMatch(/Do not say it.*work is pending.*Wait silently/);
    w.channel().receive(call("confirm", "app_status", { name: "Gmail" }, "d2"));
    w.channel().receive(completed("d2"));
    await settle();
    expect(tools).toEqual(["ask_thinker", "app_status"]);
    expect(w.channel().sent[2]!.content).toContain(first.facts);
    expect(w.channel().types().filter(t => t === "response.create")).toHaveLength(1);
    await session.close();
  });

  it("answers parallel calls, then resumes once", async () => {
    const w = world();
    await w.connect();
    w.channel().receive(call("call_1", "add_card", { kind: "note" }));
    w.channel().receive(call("call_2", "add_card", { kind: "table" }));
    w.channel().receive(call("call_2", "add_card", { kind: "table" }));
    await settle();
    expect(w.channel().types()).toEqual(["response.item.create", "response.item.create"]);
    w.channel().receive(completed());
    await settle();
    expect(w.channel().types()).toEqual(["response.item.create", "response.item.create", "response.create"]);
    w.channel().receive(call("call_3", "undo", {}));
    w.channel().receive(completed());
    await settle();
    expect(w.channel().types().slice(3)).toEqual(["response.item.create", "response.create"]);
  });

  it("applies a newer Apps snapshot to both models before going live, including reconnect", async () => {
    const w = world({ apps: first });
    let publish!: (status: AppStatus) => void;
    const unwatch = vi.fn();
    const seen: Sent[][] = [];
    const opening = w.connect({
      watchApps: cb => { publish = cb; return unwatch; },
      onEvent: event => { if (event.type === "status" && event.status === "live") seen.push([...w.channel().sent]); },
    });
    publish(removed);
    const session = await opening;
    expect(seen[0]).toMatchObject([
      { type: "session.thinking.append", content: expect.stringContaining(removed.facts) },
      { type: "response.item.create", item: { role: "developer", content: [{ text: expect.stringContaining(removed.facts) }] } },
    ]);
    w.channel().fire("close");
    publish(replacement);
    publish(first);
    await settle();
    await settle();
    expect(seen[1]).toMatchObject([
      { type: "session.thinking.append", content: expect.stringContaining(replacement.facts) },
      { type: "response.item.create", item: { role: "developer", content: [{ text: expect.stringContaining(replacement.facts) }] } },
    ]);
    await session.close();
    expect(unwatch).toHaveBeenCalledOnce();
  });

  it.each(["app_status", "ask_thinker", "answer_handoff"])("rejects a late %s answer after removing and reconnecting Gmail", async name => {
    const w = world({ apps: first });
    let publish!: (status: AppStatus) => void;
    const pending = Promise.withResolvers<unknown>();
    const session = await w.connect({
      watchApps: cb => { publish = cb; return () => {}; },
      onToolCall: () => pending.promise,
    });
    w.channel().receive(call("check", name, {}));
    w.channel().receive(completed());
    publish(removed);
    publish(replacement);
    publish(removed);
    const receipt = name === "app_status" ? {} : { pending: true, operation: "work" };
    pending.resolve({ ...receipt, ...first });
    await settle();
    const sent = w.channel().sent;
    expect(sent.filter(e => e.type === "session.thinking.append").map(e => e.content)).toEqual([
      expect.stringContaining(removed.facts), expect.stringContaining(replacement.facts),
    ]);
    const output = sent.find(e => (e.item as { call_id?: string })?.call_id === "check")?.item as { output: string };
    expect(JSON.parse(output.output)).toEqual({ ...receipt, ...replacement });
    expect(w.channel().types().includes("response.create")).toBe(name === "app_status");
    expect(JSON.stringify(sent)).not.toContain(first.facts);
    await session.close();
  });

  it("resumes after a wait when the response never reports its end", async () => {
    vi.useFakeTimers();
    const w = world();
    await w.connect();
    w.channel().receive(call("call_1", "undo", {}));
    await vi.advanceTimersByTimeAsync(100);
    expect(w.channel().types()).toEqual(["response.item.create"]);
    await vi.advanceTimersByTimeAsync(1500);
    expect(w.channel().types()).toEqual(["response.item.create", "response.create"]);
  });

  it("sends tool errors back to the drawer", async () => {
    const w = world();
    await w.connect({
      tools: PAGE_TOOLS,
      onToolCall: async () => {
        throw new Error("a diagram card needs mermaid");
      },
    });
    w.channel().receive(call("call_1", "add_card", { kind: "diagram" }));
    w.channel().receive(call("call_2", "launch_rocket", {}));
    w.channel().receive({ type: "response.event", delegation_id: "del_1", event: { type: "response.output_item.done", item: { type: "function_call", call_id: "call_3", name: "undo", arguments: "{not json" } } });
    w.channel().receive(completed());
    await settle();
    expect(w.channel().sent.slice(0, 3).map((e) => (e.item as { output: string }).output)).toEqual([
      '{"error":"unknown tool: launch_rocket"}',
      '{"error":"arguments were not valid JSON"}',
      '{"error":"a diagram card needs mermaid"}',
    ]);
    expect(w.channel().types()).toEqual(["response.item.create", "response.item.create", "response.item.create", "response.create"]);
    expect(w.events.filter((e) => e.type === "tool" && e.phase === "failed")).toHaveLength(3);
  });

  it("surfaces transcript fragments, standby, usage and errors", async () => {
    const w = world();
    const usage: unknown[] = [];
    await w.connect({ onUsage: (u) => usage.push(u) });
    const c = w.channel();
    c.receive({ type: "session.input_transcript.delta", delta: "what is due", start_ms: 100, end_ms: 900 });
    c.receive({ type: "session.output_transcript.delta", delta: " Three orders.", start_ms: 1200, end_ms: 2000 });
    c.receive({ type: "session.paused" });
    c.receive({ type: "session.resumed" });
    c.receive({ type: "session.usage.updated", usage: { seconds: 12.5 }, context_window: { usage_ratio: 0.1 } });
    c.receive({ type: "error", error: { type: "invalid_request_error", code: "responses_validation_failed", message: "bad tool", client_event_id: "egg_1" } });
    expect(w.events.slice(2)).toEqual([
      { type: "user", delta: "what is due", startMs: 100, endMs: 900 },
      { type: "assistant", delta: " Three orders.", startMs: 1200, endMs: 2000 },
      { type: "status", status: "standby" },
      { type: "status", status: "live" },
      { type: "error", message: "bad tool", code: "responses_validation_failed", fatal: false },
    ]);
    expect(usage).toEqual([{ seconds: 12.5, contextRatio: 0.1 }]);
  });

  it("pushes silent context, speech and instructions", async () => {
    const w = world();
    const session = await w.connect();
    session.pushContext("The focused field is now Due date. Before it was Status.");
    session.say("Your order is saved.");
    session.instruct("Speak more slowly.");
    session.pushContext("   ");
    expect(w.channel().sent).toEqual([
      { type: "session.thinking.append", event_id: expect.any(String), delegation_id: null, content: "(On screen now. For you to know. Do not say it or reply to it.) The focused field is now Due date. Before it was Status." },
      { type: "session.commentary.append", event_id: expect.any(String), delegation_id: null, content: "Your order is saved." },
      { type: "session.instructions.append", event_id: expect.any(String), delegation_id: null, content: "Speak more slowly." },
    ]);
    expect(new Set(w.channel().sent.map((e) => e.event_id)).size).toBe(3);
  });

  it("sends typed text as a user message, then asks for a response", async () => {
    const w = world();
    const session = await w.connect();
    session.sendText(" show my orders ");
    expect(w.channel().sent).toEqual([
      { type: "response.item.create", event_id: expect.any(String), item: { type: "message", role: "user", content: [{ type: "input_text", text: "show my orders" }] } },
      { type: "response.create", event_id: expect.any(String) },
    ]);
  });

  it("sends session instructions and, when asked, the tools once started", async () => {
    const w = world();
    await w.connect({ instructions: "The user prefers Dutch.", tools: PAGE_TOOLS, syncTools: true });
    expect(w.channel().sent).toEqual([
      { type: "session.instructions.append", event_id: expect.any(String), delegation_id: null, content: "The user prefers Dutch." },
      { type: "session.update", event_id: expect.any(String), session: { delegation: { responses: { tools: PAGE_TOOLS } } } },
    ]);
  });

  it("mutes the session and the track", async () => {
    const w = world();
    const session = await w.connect();
    session.setMuted(true);
    expect(w.tracks[0]!.enabled).toBe(false);
    session.setMuted(false);
    expect(w.tracks[0]!.enabled).toBe(true);
    expect(w.channel().types()).toEqual(["session.input_audio.mute", "session.input_audio.unmute"]);
    expect(session.micLevel()).toBe(0);
    expect(session.outLevel()).toBe(0);
  });

  it("forwards client delegation to the callback", async () => {
    const w = world();
    const got: ClientDelegation[] = [];
    await w.connect({ onDelegation: (d) => got.push(d) });
    w.channel().receive({ type: "session.delegation.created", delegation: { id: "del_7", type: "delegation", target: "client" } });
    expect(got).toHaveLength(1);
    got[0]!.think("Reading the orders.");
    got[0]!.say("Two orders are late.");
    expect(w.channel().sent).toEqual([
      { type: "session.thinking.append", event_id: expect.any(String), delegation_id: "del_7", content: "Reading the orders." },
      { type: "session.commentary.append", event_id: expect.any(String), delegation_id: "del_7", content: "Two orders are late." },
    ]);
  });

  it("closes: asks, waits for session.closed, then releases everything", async () => {
    const w = world();
    const session = await w.connect();
    await session.close();
    expect(w.channel().types()).toEqual(["session.close"]);
    expect(w.peers[0]!.closed).toBe(true);
    expect(w.tracks[0]!.stopped).toBe(true);
    expect(w.events.at(-1)).toEqual({ type: "status", status: "closed", reason: "close_requested" });
    session.pushContext("ignored");
    expect(w.channel().types()).toEqual(["session.close"]);
  });

  it("closes with a fade: the voice falls silent before the session is asked to close", async () => {
    const w = world();
    const session = await w.connect();
    w.peers[0]!.fire("track", { streams: [{ getTracks: () => [] }] });
    await session.close({ fadeMs: 800 });
    expect(w.steps.slice(3)).toEqual(["fade 800", "stop audio"]);
    expect(w.channel().types()).toEqual(["session.close"]);
    expect(w.peers[0]!.closed).toBe(true);
  });

  it("reconnects after a drop, seeded with recent turns", async () => {
    const w = world();
    const session = await w.connect({ resume: [{ role: "assistant", text: "Welcome back." }] });
    expect(w.posts[0]!.body.resume).toEqual([{ role: "assistant", text: "Welcome back." }]);
    const first = w.channel();
    first.receive({ type: "session.input_transcript.delta", delta: "add a note" });
    first.receive({ type: "session.input_transcript.delta", delta: " about milk" });
    first.receive({ type: "session.output_transcript.delta", delta: "Done." });
    session.setMuted(true);
    first.fire("close");
    await settle();
    await settle();
    expect(w.peers).toHaveLength(2);
    expect(w.peers[0]!.closed).toBe(true);
    expect(w.posts[1]!.body).toEqual({
      sdp: "offer-2",
      resume: [
        { role: "assistant", text: "Welcome back." },
        { role: "user", text: "add a note about milk" },
        { role: "assistant", text: "Done." },
      ],
    });
    expect(w.events.filter((e) => e.type === "status").map((e) => e.status)).toEqual(["connecting", "live", "reconnecting", "live"]);
    expect(w.channel().types()).toEqual(["session.input_audio.mute"]);
    session.pushContext("The page is Orders.");
    expect(w.channel().types()).toEqual(["session.input_audio.mute", "session.thinking.append"]);
    expect(first.types()).toEqual(["session.input_audio.mute"]);
  });

  it("drops tool results from a session that is gone, and does not reconnect after a content stop", async () => {
    const w = world();
    let release!: () => void;
    await w.connect({ onToolCall: () => new Promise((resolve) => (release = () => resolve("late"))) });
    const first = w.channel();
    first.receive(call("call_1", "read", {}));
    first.receive({ type: "session.closed", reason: "content" });
    release();
    await settle();
    expect(first.sent).toEqual([]);
    expect(w.peers).toHaveLength(1);
    expect(w.events.at(-1)).toMatchObject({ type: "tool", phase: "done" });
    expect(w.events.filter((e) => e.type === "status").at(-1)).toEqual({ type: "status", status: "closed", reason: "content" });
  });
});
