import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { Services } from "../src/services.ts";
import { canTryCodexLive, forgetCodexLive } from "../src/runs/codex-live.ts";
import { createVoiceSession, LivePreparation } from "../src/voice/session.ts";
import { stopCodexVoice } from "../src/voice/codex-voice.ts";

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
  notice = (_method: string, _params: unknown) => {};
  ends: (() => void)[] = [];
  onNotice(fn: typeof this.notice) { this.notice = fn; }
  onEnd(fn: () => void) { this.ends.push(fn); }
  onRequest() {}
  close() { this.closed = true; for (const fn of this.ends) fn(); }
  async request(method: string, params: any) {
    this.calls.push(method);
    if (method === "account/read") return { account: { type: "chatgpt", planType: "pro" } };
    if (method === "thread/start") return { thread: { id: "thread" } };
    if (method === "thread/realtime/start" && params.transport.sdp === "from-browser") { this.prompt = params.prompt; this.accept(); }
    return {};
  }
  accept() { this.notice("thread/realtime/sdp", { threadId: "thread", sdp: "answer" }); }
}

const s = {
  reach: { begun: false, setupMark: "test" },
  logins: { view: async () => ({ logins: [{ site: "mail.google.com" }] }) },
  keys: {}, settings: { ears: "local", models: {} }, livePreparation: new LivePreparation(),
  egg: { dir: "/workspace", definition: { egg: { name: "Home" }, hatchlings: {}, collections: {}, pages: {} } },
} as unknown as Services;

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubEnv("CODEX_HOME", process.cwd());
  servers.length = 0;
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
