import { describe, expect, it } from "vitest";
import type { VoiceEvent } from "../src/contract.ts";
import { codexRelay } from "../src/codex-relay.ts";
import { connectGptLive, type GptLiveDeps, type GptLiveOptions } from "../src/gpt-live.ts";
import type { AppStatus } from "@egg/schema";

type Fn = (event: { data?: unknown }) => void;
type Post = { url: string; body: Record<string, unknown> };
type Polled = { calls?: { id: string; name: string; args: unknown }[]; heard?: { type: string; delta: string }[]; closed?: boolean };

class Emitter {
  listeners = new Map<string, Fn[]>();
  addEventListener(type: string, fn: Fn) { this.listeners.set(type, [...(this.listeners.get(type) ?? []), fn]); }
  fire(type: string, event: { data?: unknown } = {}) { for (const fn of this.listeners.get(type) ?? []) fn(event); }
}

const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

/** A daemon that hands out `polls` in order, then holds the last poll open until the test lets it go. */
function daemon(polls: Polled[]) {
  const posts: Post[] = [];
  let hold: ((p: Polled) => void) | null = null;
  const fetch: GptLiveDeps["fetch"] = async (url, init) => {
    const body = JSON.parse(init.body) as Record<string, unknown>;
    posts.push({ url, body });
    if (url === "/api/voice/session") return { ok: true, status: 201, json: async () => ({ sdp: "answer", sessionId: "v1", via: "codex", calls: "/api/voice/codex/v1" }) };
    if (url !== "/api/voice/codex/v1") return { ok: true, status: 200, json: async () => ({ ok: true }) };
    const next = polls.shift();
    const polled = next ?? await new Promise<Polled>((resolve) => { hold = resolve; });
    return { ok: true, status: 200, json: async () => polled };
  };
  return { posts, fetch, release: (p: Polled = { closed: true }) => hold?.(p) };
}

describe("Codex relay", () => {
  it("runs Codex's tool calls in the page and answers on the next poll", async () => {
    const d = daemon([{ calls: [{ id: "c1", name: "add_card", args: { kind: "note" } }, { id: "c2", name: "rm_rf", args: {} }], heard: [{ type: "user", delta: "hi" }] }]);
    const events: VoiceEvent[] = [];
    const heard: unknown[] = [];
    const closed: string[] = [];
    codexRelay({
      calls: "/api/voice/codex/v1", fetch: d.fetch, sleep: async () => {}, allowed: ["add_card"],
      onToolCall: async (name, args) => ({ ran: name, args }), onEvent: (e) => events.push(e),
      onHeard: (h) => heard.push(h), onClosed: (r) => closed.push(r),
    });
    await tick(); await tick();
    expect(heard).toEqual([{ type: "user", delta: "hi" }]);
    expect(d.posts[1]!.body.answers).toEqual([
      { id: "c1", result: { ran: "add_card", args: { kind: "note" } } },
      { id: "c2", error: "unknown tool: rm_rf" },
    ]);
    expect(events.map((e) => e.type === "tool" && e.phase).sort()).toEqual(["done", "failed", "start"]);
    d.release();
    await tick();
    expect(closed).toEqual(["closed"]);
  });

  it("gives up after polls fail in a row, keeping its answers until then", async () => {
    let n = 0;
    const closed: string[] = [];
    codexRelay({
      calls: "/c", sleep: async () => {}, onToolCall: async () => ({}), onEvent: () => {}, onHeard: () => {}, onClosed: (r) => closed.push(r),
      fetch: async () => { n++; return { ok: false, status: 502, json: async () => ({}) }; },
    });
    await tick(); await tick(); await tick();
    expect(n).toBe(3);
    expect(closed).toEqual(["connection_lost"]);
  });
});

describe("GPT-Live through Codex", () => {
  function world(polls: Polled[]) {
    const d = daemon(polls);
    let channel!: Emitter & { readyState: string; sent: string[]; send(s: string): void; close(): void };
    class Peer extends Emitter {
      connectionState = "new"; iceGatheringState = "complete"; localDescription: { sdp: string } | null = null;
      addTrack() {}
      createDataChannel() { channel = Object.assign(new Emitter(), { readyState: "connecting", sent: [] as string[], send(s: string) { this.sent.push(s); }, close() {} }); return channel; }
      async createOffer() { return { type: "offer", sdp: "offer" }; }
      async setLocalDescription(x: { sdp?: string }) { this.localDescription = { sdp: x.sdp! }; }
      // Codex sends no session.started: the channel opening is the start.
      async setRemoteDescription() { queueMicrotask(() => { channel.readyState = "open"; channel.fire("open"); }); }
      close() {}
    }
    const usage: { seconds: number; plan?: boolean }[] = [];
    const events: VoiceEvent[] = [];
    const deps: GptLiveDeps = {
      RTCPeerConnection: Peer, getUserMedia: async () => ({ getTracks: () => [{ enabled: true, stop() {} }] }),
      fetch: d.fetch, playRemote: () => () => {}, sleep: async () => {}, now: () => Date.now(),
    };
    const connect = (options: Partial<GptLiveOptions> = {}) => connectGptLive({ sessionUrl: "/api/voice/session", onEvent: (e) => events.push(e), onToolCall: async name => name === "ask_thinker" ? { pending: true, facts: "Gmail is connected." } : { ok: 1 }, onUsage: (u) => usage.push(u), autoReconnect: false, ...options }, deps);
    return { d, events, usage, connect, sent: () => channel.sent };
  }

  it("sends verified connections directly to the voice over the relay", async () => {
    const w = world([{ calls: [{ id: "check", name: "ask_thinker", args: { task: "Check Gmail" } }] }]);
    const session = await w.connect();
    await tick();
    expect(w.d.posts.find(p => p.url.endsWith("/text"))?.body).toMatchObject({
      role: "developer", text: expect.stringContaining("Gmail is connected."),
    });
    await session.close();
    w.d.release();
  });

  it("tells the Codex speaker once that the email check is pending even without an Apps change", async () => {
    const gmail = { revision: 1, facts: "Gmail saved", connectedApps: ["Gmail"], sitesChecked: true, catalogChecked: true };
    const w = world([{ calls: [{ id: "read", name: "ask_thinker", args: { task: "check email" } }] }]);
    const tools: string[] = [];
    const session = await w.connect({
      watchApps: update => { update(gmail); return () => {}; },
      onToolCall: async name => { tools.push(name); return { ...gmail, pending: true, operation: "warm" }; },
    });
    await tick();
    expect(tools).toEqual(["ask_thinker"]);
    expect(w.d.posts.filter(p => p.url.endsWith("/text")).map(p => p.body)).toEqual([
      { role: "developer", text: expect.stringMatching(/Do not say it.*work is pending.*Wait silently/) },
    ]);
    expect(w.sent()).toHaveLength(0);
    await session.close();
    w.d.release();
  });

  it("rechecks queued Apps answers after a parallel Codex tool delayed the poll", async () => {
    const first = { revision: 10, facts: "First account", connectedApps: ["Gmail"], sitesChecked: true, catalogChecked: true };
    const later = { ...first, revision: 11, facts: "Replacement account" };
    const wait = Promise.withResolvers<unknown>();
    let publish!: (status: AppStatus) => void;
    const w = world([{ calls: [{ id: "check", name: "app_status", args: {} }, { id: "draw", name: "add_card", args: {} }] }]);
    const session = await w.connect({
      watchApps: cb => { publish = cb; return () => {}; },
      onToolCall: async name => name === "app_status" ? first : wait.promise,
    });
    await tick();
    publish(later);
    wait.resolve({ ok: true });
    await tick();
    expect(w.d.posts.filter(p => p.url.endsWith("/text"))).toHaveLength(0);
    expect(w.d.posts.at(-1)!.body.answers).toEqual([{ id: "check", result: later }, { id: "draw", result: { ok: true } }]);
    await session.close();
    w.d.release();
  });

  it("starts on an open channel, relays Codex's transcript, and sends text through the daemon", async () => {
    const w = world([{ heard: [{ type: "assistant", delta: "Hello" }] }]);
    const session = await w.connect();
    expect(w.events).toContainEqual({ type: "status", status: "live", sessionId: "v1" });
    await tick(); await tick();
    expect(w.events).toContainEqual({ type: "assistant", delta: "Hello" });
    session.sendText("make a list");
    session.say("Done.");
    session.setMuted(true);
    expect(w.sent()).toEqual([]);
    expect(w.d.posts.filter((p) => p.url.endsWith("/text")).map((p) => p.body)).toEqual([
      { role: "user", text: "make a list" },
      { role: "speech", text: "Done." },
    ]);
    await session.close();
    expect(w.d.posts.at(-1)!.url).toBe("/api/voice/codex/v1/stop");
    w.d.release();
  });
});
