import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { StreamEventBody } from "@egg/schema";
import type { Services } from "../src/services.ts";
import { canTryCodexLive, forgetCodexLive } from "../src/runs/codex-live.ts";
import { createVoiceSession, LivePreparation } from "../src/voice/session.ts";
import { codexVoicePoll, stopCodexVoice } from "../src/voice/codex-voice.ts";
import { appsChanged, appStatus } from "../src/cloud/app-access.ts";

vi.mock("../src/runs/codex-sign-in.ts", () => ({ bundledCodex: () => ["codex"], codexSignIn: async () => "chatgpt" }));
vi.mock("../src/runs/codex-rpc.ts", () => ({ openCodexRpc: async () => {
  const server = new Server();
  servers.push(server);
  return server;
} }));

const servers: Server[] = [];
class Server {
  closed = false;
  calls: string[] = [];
  prompt = "";
  drawer = "";
  voiceUpdates: string[] = [];
  drawerUpdates: string[] = [];
  notice = (_method: string, _params: unknown) => {};
  ends: (() => void)[] = [];
  onNotice(fn: typeof this.notice) { this.notice = fn; }
  onEnd(fn: () => void) { this.ends.push(fn); }
  onRequest() {}
  close() { this.closed = true; for (const fn of this.ends) fn(); }
  async request(method: string, params: any) {
    this.calls.push(method);
    if (method === "account/read") return { account: { type: "chatgpt", planType: "pro" } };
    if (method === "thread/start") { this.drawer = params.developerInstructions; return { thread: { id: "thread" } }; }
    if (method === "thread/realtime/appendText") this.voiceUpdates.push(params.text);
    if (method === "thread/inject_items") this.drawerUpdates.push(params.items[0].content[0].text);
    if (method === "thread/realtime/start" && params.transport.sdp === "from-browser") { this.prompt = params.prompt; this.accept(); }
    return {};
  }
  accept() { this.notice("thread/realtime/sdp", { threadId: "thread", sdp: "answer" }); }
}

let signIn = "first";
const listeners = new Set<(event: StreamEventBody) => void>();
const stream = {
  emit(event: StreamEventBody) { for (const listener of listeners) listener(event); },
  subscribe(listener: (event: StreamEventBody) => void) { listeners.add(listener); return () => listeners.delete(listener); },
};
const s = {
  cloud: { connected: false },
  reach: { begun: false, setupMark: "test" },
  logins: { view: async () => ({ logins: signIn ? [{ site: "mail.google.com", at: signIn }] : [] }), localState: () => ({}) },
  keys: {}, settings: { ears: "local", models: {} }, livePreparation: new LivePreparation(),
  egg: { dir: "/workspace", stream, definition: { egg: { name: "Home" }, hatchlings: {}, collections: {}, pages: {} } },
} as unknown as Services;

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubEnv("CODEX_HOME", process.cwd());
  servers.length = 0;
  signIn = "first";
});
afterEach(() => {
  s.livePreparation.stop();
  forgetCodexLive();
  vi.unstubAllEnvs();
  vi.useRealTimers();
});

const prepare = async () => {
  s.livePreparation.sync(s, true);
  s.livePreparation.sync(s, true);
  await vi.dynamicImportSettled();
  expect(servers).toHaveLength(2);
  expect(servers[0].calls).toContain("account/read");
  expect(servers[1].calls).toEqual(["thread/start"]);
};

it("warms while This Mac is selected, shares an unfinished check, takes the ready thread once and replaces it", async () => {
  await prepare();
  expect(canTryCodexLive()).toBe(true);
  const start = createVoiceSession(s, "from-browser");
  await vi.advanceTimersByTimeAsync(20);
  expect(servers[1].calls).toEqual(["thread/start"]);
  servers[0].accept();
  await vi.advanceTimersByTimeAsync(1500);
  const first = await start;
  expect(first.via).toBe("codex");
  expect(servers[1].prompt).toContain("Gmail is connected through a saved website sign-in");
  expect(servers[1].drawer).toContain(first.apps.facts);
  expect(servers[1].prompt).toContain(first.apps.facts);
  expect(servers[1].calls).toEqual(["thread/start", "thread/realtime/start"]);
  expect(servers[2].calls).toEqual(["thread/start"]);
  stopCodexVoice(first.sessionId);
  const second = await createVoiceSession(s, "from-browser");
  expect(servers[2].calls).toEqual(["thread/start", "thread/realtime/start"]);
  expect(servers[3].calls).toEqual(["thread/start"]);
  stopCodexVoice(second.sessionId);
  forgetCodexLive();
  await vi.advanceTimersByTimeAsync(60_000);
  expect(servers.every(r => r.closed)).toBe(true);
  expect(servers).toHaveLength(4);
});

it("retires a warm Codex drawer on removal and re-add before the first spoken question", async () => {
  await prepare();
  expect(servers[1].drawer).toContain("Sign-in version: first");
  servers[0].accept();
  await vi.advanceTimersByTimeAsync(1500);
  signIn = "";
  appsChanged(s);
  const removed = await createVoiceSession(s, "from-browser");
  expect(servers[1].closed).toBe(true);
  expect(removed.apps.connectedApps).toEqual([]);
  expect(servers[2].prompt).toContain(removed.apps.facts);
  expect(servers[2].drawer).toContain(removed.apps.facts);
  stopCodexVoice(removed.sessionId);
  signIn = "replacement";
  appsChanged(s);
  const next = await createVoiceSession(s, "from-browser");
  expect(servers[3].closed).toBe(true);
  expect(next.apps.revision).toBeGreaterThan(removed.apps.revision);
  expect(next.apps.facts).toContain("Sign-in version: replacement");
  expect(servers[4].prompt).toContain(next.apps.facts);
  expect(servers[4].drawer).toContain(next.apps.facts);
  signIn = "changed while speaking";
  appsChanged(s);
  const active = await appStatus(s);
  expect(servers[4].voiceUpdates.at(-1)).toContain(active.facts);
  expect(servers[4].drawerUpdates.at(-1)).toContain(active.facts);
  expect(servers[2].voiceUpdates).toHaveLength(0);
  const pending = codexVoicePoll(next.sessionId);
  servers[4].close();
  expect((await pending).closed).toBe(true);
  expect(listeners.size).toBe(0);
});

it("drops a denied spare and does not retry it on the next tick", async () => {
  await prepare();
  servers[0].notice("thread/realtime/error", { threadId: "thread" });
  await vi.advanceTimersByTimeAsync(61_000);
  expect(canTryCodexLive()).toBe(false);
  expect(servers).toHaveLength(2);
  expect(servers.every(r => r.closed)).toBe(true);
});

it("ignores a late success after sign-out and closes the unused thread", async () => {
  await prepare();
  servers[0].accept();
  forgetCodexLive();
  await vi.advanceTimersByTimeAsync(2000);
  expect(canTryCodexLive()).toBe(false);
  expect(servers.every(r => r.closed)).toBe(true);
});

it("replaces a crashed spare without needing a mic press", async () => {
  await prepare();
  servers[0].accept();
  servers[1].close();
  await vi.advanceTimersByTimeAsync(60_000);
  await vi.dynamicImportSettled();
  expect(servers[2].calls).toEqual(["thread/start"]);
});

it("does not launch Codex if a direct key is saved or the user is signed out", async () => {
  s.livePreparation.sync({ ...s, keys: { openai: "test" } } as Services, true);
  s.livePreparation.sync(s, false);
  await vi.dynamicImportSettled();
  expect(servers).toHaveLength(0);
});
