import { describe, expect, it, vi } from "vitest";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { WebSocket } from "ws";
import { CloudSetup } from "../src/cloud/setup.ts";
import { attachTokenTerminal, bundledClaude } from "../src/cloud/token-terminal.ts";
import { FakeDriver } from "../src/runs/fake.ts";
import { Services } from "../src/services.ts";
import { waitingSetups } from "../src/runs/setup-queue.ts";
import { letGo } from "../src/hatchlings/profile.ts";
import { newEgg } from "./fixture.ts";

const base = { egg: "Test", agent: "fake" as const, models: { voice: "", drawer: "", thinker: null, helper: null, judge: "" }, sandbox: false };
const cloudHatchling = { id: "h_prices", name: "Pip", job: "Keep prices current", kind: "researcher", runs: "cloud+local", schedule: "manual", scope: { read: [], write: [], definition: false, internet: false }, approval: { auto: [], ask: [] }, budget: { tokensPerRun: 1000, runsPerDay: 1 }, createdBy: "h_first", why: "A test" };

async function world(keys: Record<string, string>, settings: Record<string, unknown> = {}) {
  const egg = await newEgg();
  const calls: { method: string; path: string; body: any }[] = [];
  const fetcher = (async (url: string, init: RequestInit) => {
    calls.push({ method: init.method ?? "GET", path: new URL(url).pathname, body: init.body ? JSON.parse(String(init.body)) : null });
    return new Response(JSON.stringify({ ok: true, providers: [] }), { headers: { "content-type": "application/json" } });
  }) as unknown as typeof fetch;
  const s = new Services(egg, { driver: new FakeDriver(), settings: { ...base, ...settings } as never, keys: { cloudUrl: "https://cloud.test", cloudToken: "t", ...keys }, fetcher });
  return { egg, s, calls };
}

describe("model keys go from the app to the cloud", () => {
  it("sends the keys it has, and never wipes one it does not hold", async () => {
    const { s, calls } = await world({ openai: "sk-test-openai-key" });
    await s.cloud.sync();
    expect(calls[0]).toEqual({ method: "PUT", path: "/keys", body: { keys: { openai: "sk-test-openai-key" } } });
    const none = await world({});
    await none.s.cloud.sync();
    expect(none.calls).toEqual([]);
  });
  it("does nothing when no cloud is connected", async () => {
    const { s, calls } = await world({ cloudUrl: "", openai: "sk-test-openai-key" });
    await s.cloud.sync();
    expect(calls).toEqual([]);
  });
});

describe("what a cloud hatchling thinks with", () => {
  it("opens the main agent first and reports only credential names confirmed by the worker", async () => {
    const { s } = await world({ claudeToken: "local-only" }, { agent: "codex", cloudAgent: "claude" });
    try {
      const call = vi.spyOn(s.cloud, "call").mockResolvedValueOnce({ providers: ["openai", "claude-token", "other"], build: "v1" });
      expect(await s.cloud.terminalAccess()).toEqual({ main: "codex", shared: ["openai", "claude-token"] });
      expect(call).toHaveBeenCalledWith("GET", "/keys");
      call.mockRejectedValueOnce(new Error("offline"));
      expect(await s.cloud.terminalAccess()).toEqual({ main: "codex", shared: null });
    } finally { await s.stop(); }
  });

  it.each([[undefined, "codex"], ["claude", "claude"]] as const)("asks for the chosen sign-in when the cloud choice is %s", async (cloudAgent, expected) => {
    const { s, egg } = await world({}, { agent: "codex", cloudAgent });
    try {
      vi.spyOn(s.cloud, "state").mockResolvedValue({ machine: { thinksWith: { agent: "claude", by: "nothing" } } } as never);
      expect(await s.cloud.runNow(cloudHatchling as never)).toMatchObject({ error: "needs-sign-in" });
      expect(egg.stream.since(0)).toContainEqual(expect.objectContaining({ type: "cloud-auth-needed", hatchling: "h_prices", agent: expected }));
    } finally { await s.stop(); }
  });

  it("asks a new helper for its own ChatGPT login even with a key for voice", async () => {
    const { s, egg } = await world({ openai: "voice-key" }, { agent: "codex", byKey: false });
    const state = { machine: { signedIn: [], thinksWith: { agent: "codex", by: "key" } } };
    try {
      const call = vi.spyOn(s.cloud, "call").mockResolvedValueOnce({ created: true, state });
      await s.bus.arrive(cloudHatchling, true);
      expect(call.mock.calls[0]?.[3]).toMatchObject({ "x-egg-model-access": "subscription" });
      const message = "Sign in to ChatGPT (Codex CLI) on Pip’s cloud computer.";
      const cards = waitingSetups(s);
      expect(cards).toMatchObject([{ title: "ChatGPT sign-in needed", hatchling: "h_prices",
        target: { kind: "helper-model", hatchling: "h_prices", agent: "codex", access: "subscription" } }]);
      expect(egg.stream.since(0)).toContainEqual(expect.objectContaining({ type: "setups", setups: cards }));
      expect(egg.stream.since(0).some(e => e.type === "cloud-auth-needed")).toBe(false);
      const read = vi.spyOn(s.cloud, "state").mockResolvedValue(state as never);
      expect(await s.cloud.helperState("h_prices")).toMatchObject({ modelNeeded: { agent: "codex", access: "subscription" } });
      expect(await s.errands.send(cloudHatchling as never, "Get prices")).toBe(message);
      expect(call.mock.calls.some(([, path]) => path.includes("/run"))).toBe(false);
      expect(waitingSetups(s)).toEqual(cards);
      expect(egg.stream.since(0).filter(e => e.type === "setups")).toHaveLength(1);
      read.mockRejectedValueOnce(new Error("offline"));
      await expect(s.cloud.helperState("h_prices")).rejects.toThrow("offline");
      expect(waitingSetups(s)).toEqual(cards);
      read.mockResolvedValue({ machine: { signedIn: ["codex"] } } as never);
      await s.cloud.helperState("h_prices");
      expect(waitingSetups(s)).toEqual([]);
    } finally { await s.stop(); }
  });

  it("rechecks existing computers and drops a removed helper even if a late read reports missing access", async () => {
    const { s } = await world({}, { agent: "claude", byKey: false });
    try {
      const state = { machine: { signedIn: [], thinksWith: { agent: "claude", by: "nothing" } } };
      vi.spyOn(s.cloud, "call").mockResolvedValue({ created: false, state });
      const h = await s.bus.arrive(cloudHatchling, true);
      expect(waitingSetups(s)).toMatchObject([{ title: "Claude sign-in needed", hatchling: h.id }]);
      await letGo(s, h);
      await s.inStep.reconcile();
      expect(waitingSetups(s)).toEqual([]);
      vi.spyOn(s.cloud, "state").mockResolvedValue(state as never);
      await s.cloud.helperState(h.id);
      expect(waitingSetups(s)).toEqual([]);
    } finally { await s.stop(); }
  });

  it("keeps failed setup until the helper’s computer is configured", async () => {
    const { s } = await world({});
    try {
      vi.spyOn(s.cloud, "call").mockRejectedValueOnce(new Error("offline"));
      const h = await s.bus.arrive(cloudHatchling, true);
      expect(waitingSetups(s)).toMatchObject([{ target: { kind: "retry-computer", hatchling: h.id } }]);
      await s.cloud.provision(h);
      expect(waitingSetups(s)).toEqual([]);
    } finally { await s.stop(); }
  });

  it("offers one connection when multiple cloud helpers lack a cloud account", async () => {
    const { s } = await world({ cloudUrl: "" });
    try {
      await s.bus.arrive(cloudHatchling, true);
      await s.bus.arrive({ ...cloudHatchling, id: "h_two", name: "Wren" }, true);
      await s.inStep.reconcile();
      expect(waitingSetups(s)).toMatchObject([{ target: { kind: "cloud" } }]);
    } finally { await s.stop(); }
  });

  it("opens model keys when a paid API is selected and only the CLI is signed in", async () => {
    const { s, egg } = await world({}, { agent: "codex", cloudAgent: "codex", cloudAccess: "key" });
    try {
      await s.bus.arrive(cloudHatchling, true);
      vi.spyOn(s.cloud, "state").mockResolvedValue({ machine: { signedIn: ["codex"], thinksWith: { agent: "codex", by: "sign-in" } } } as never);
      expect(await s.cloud.runNow(cloudHatchling as never)).toMatchObject({ error: "needs-api-key" });
      expect(waitingSetups(s)).toMatchObject([{ title: "OpenAI API key needed", target: { kind: "helper-model", hatchling: "h_prices", agent: "codex", access: "key" } }]);
      expect(egg.stream.since(0)).toContainEqual(expect.objectContaining({ type: "cloud-auth-needed", agent: "codex", access: "key",
        message: "Add an OpenAI API key in Settings → Helpers for Pip’s cloud computer." }));
    } finally { await s.stop(); }
  });

  it("is the owner's choice, sent as it is; with no choice nothing is sent and the cloud half picks", async () => {
    expect((await world({ openai: "sk-o" })).s.cloud.agent).toBeUndefined();
    expect((await world({ anthropic: "sk-a", openai: "sk-o" }, { cloudAgent: "codex" })).s.cloud.agent).toBe("codex");
    const chosen = await world({ openai: "sk-o" }, { cloudAgent: "codex" });
    await chosen.s.cloud.provision(cloudHatchling as never);
    expect(chosen.calls[0]).toMatchObject({ method: "POST", path: "/h/h_prices/provision", body: { agent: "codex" } });
    const open = await world({ openai: "sk-o" });
    await open.s.cloud.provision(cloudHatchling as never);
    expect(open.calls[0]!.body).not.toHaveProperty("agent");
  });
});

describe("one Claude subscription for every cloud hatchling", () => {
  it("goes to the cloud with the keys, under its own name", async () => {
    const { s, calls } = await world({ openai: "sk-test-openai-key", claudeToken: "sk-ant-oat01-a-token-from-setup-token" });
    await s.cloud.sync();
    expect(calls[0]).toEqual({ method: "PUT", path: "/keys", body: { keys: { openai: "sk-test-openai-key", "claude-token": "sk-ant-oat01-a-token-from-setup-token" } } });
  });
  it("is taken away from the cloud only when the owner removes it", async () => {
    const { s, calls } = await world({});
    await s.cloud.sync();
    expect(calls).toEqual([]);
    await s.cloud.forget("claude-token");
    expect(calls[0]).toEqual({ method: "PUT", path: "/keys", body: { keys: { "claude-token": null } } });
  });
});

describe("the terminal that shows Anthropic's token command", () => {
  const listen = (server: Server) => new Promise<number>((resolve) => server.listen(0, "127.0.0.1", () => resolve((server.address() as AddressInfo).port)));
  async function terminal(command: string[] | null) {
    const server = createServer((_req, res) => res.writeHead(404).end());
    const close = attachTokenTerminal(server, () => command);
    const port = await listen(server);
    const open = (origin = "http://localhost:5173") => {
      const ws = new WebSocket(`ws://127.0.0.1:${port}/api/claude-token/terminal?cols=120&rows=30`, { origin });
      const frames: string[] = [];
      let bytes = "";
      ws.on("message", (data, binary) => { if (binary) bytes += data.toString(); else frames.push(data.toString()); });
      return { ws, frames, text: () => bytes, closed: new Promise<void>((r) => ws.on("close", () => r())), refused: new Promise<number>((r) => ws.on("unexpected-response", (_q, res) => r(res.statusCode ?? 0))) };
    };
    return { open, stop: () => { close(); server.close(); } };
  }

  it("runs the fixed command on a real terminal of the asked size, and carries keys in and the screen out", async () => {
    const t = await terminal(["/bin/sh", "-c", 'test -t 1 && printf "on a terminal "; stty size; read answer; printf "got %s at " "$answer"; stty size']);
    const page = t.open();
    await new Promise<void>((r) => page.ws.on("open", () => r()));
    for (let i = 0; i < 200 && !page.text().includes("30 120"); i++) await new Promise((r) => setTimeout(r, 10));
    expect(page.text()).toContain("on a terminal");
    expect(page.text()).toContain("30 120");
    page.ws.send(JSON.stringify({ type: "resize", cols: 90, rows: 20 }));
    page.ws.send(Buffer.from("a code\r"));
    await page.closed;
    expect(page.text()).toContain("got a code at 20 90");
    expect(page.frames[0]).toBe('{"type":"ready"}');
    expect(page.frames.at(-1)).toBe('{"type":"exit","code":0}');
    t.stop();
  });
  it("says so when this computer cannot run it, and answers only this machine", async () => {
    const t = await terminal(null);
    const page = t.open();
    await page.closed;
    expect(page.frames[0]).toContain("not available");
    expect(await t.open("https://elsewhere.example").refused).toBe(403);
    t.stop();
  });
  it("finds the Claude Code that ships with Egg", () => {
    expect(bundledClaude()).toMatch(/claude-agent-sdk-[a-z0-9]+-[a-z0-9]+\/claude$/);
  });
});

describe("setting the cloud up from the app", () => {
  const run = (script: string) => new Promise<CloudSetup>((resolve) => { const setup = new CloudSetup(["bash", "-c", script]); setup.start(() => resolve(setup)); });
  it("follows the steps and ends connected", async () => {
    const setup = await run('printf "\\n== Cloudflare sign-in\\nSigned in.\\n\\n== Deploying\\nUploaded\\n"');
    expect(setup.state).toEqual({ status: "done", step: "Connected", detail: "" });
  });
  it("says where it stopped and why", async () => {
    const setup = await run('printf "\\n== Storage\\n"; echo "Stopped: R2 has to be turned on for the account first." >&2; exit 1');
    expect(setup.state).toEqual({ status: "failed", step: "Storage", detail: "R2 has to be turned on for the account first." });
  });
});
