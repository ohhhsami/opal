// Setup a step at a time (plan/48-onboarding.md). The settings and workspaces here are this test's own:
// the folders are named before anything that reads them is loaded.
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { join } from "node:path";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { WebSocket } from "ws";
import { attachClaudeTerminal, claudeReplies, claudeSignIn, forgetClaudeSignIn, readClaudeStatus, reasonOf } from "../src/runs/claude-sign-in.ts";

const scratch = join(process.cwd(), ".scratch", "shared-cloud-onboarding");
mkdirSync(scratch, { recursive: true });
const tmp = mkdtempSync(join(scratch, "test-"));
afterAll(() => rmSync(scratch, { recursive: true, force: true }));

const says = (text: string, code = 0) => ["/bin/sh", "-c", `echo '${text}'; exit ${code}`, "sh"];
const IN = '{ "loggedIn": true, "authMethod": "claude.ai", "apiProvider": "firstParty", "subscriptionType": "max" }';
const OUT = '{ "loggedIn": false, "authMethod": "none", "apiProvider": "firstParty" }';

describe("the Claude sign-in on this Mac", () => {
  const before = { dir: process.env.CLAUDE_CONFIG_DIR, key: process.env.ANTHROPIC_API_KEY };
  afterEach(() => {
    forgetClaudeSignIn();
    if (before.dir === undefined) delete process.env.CLAUDE_CONFIG_DIR; else process.env.CLAUDE_CONFIG_DIR = before.dir;
    if (before.key === undefined) delete process.env.ANTHROPIC_API_KEY; else process.env.ANTHROPIC_API_KEY = before.key;
  });

  it("reads what Claude Code says about its sign-in", () => {
    expect(readClaudeStatus(IN)).toEqual({ how: "subscription", plan: "Max" });
    expect(readClaudeStatus(OUT)).toBeNull();
    expect(readClaudeStatus('{ "loggedIn": true, "authMethod": "console" }')).toEqual({ how: "console", plan: null });
    expect(readClaudeStatus('{ "loggedIn": true, "authMethod": "claude.ai" }')).toEqual({ how: "subscription", plan: null });
    expect(readClaudeStatus("a warning first\n" + IN)).toEqual({ how: "subscription", plan: "Max" });
    expect(readClaudeStatus("not signed in")).toBeNull();
  });

  it("gives one line of why, whatever was printed", () => {
    expect(reasonOf("\u001b[31mError: Invalid API key\u001b[0m\n\n")).toBe("Invalid API key");
    expect(reasonOf("first\nAPI Error: Usage limit reached")).toBe("Usage limit reached");
    expect(reasonOf("")).toBe("No answer");
    expect(reasonOf("anything", true)).toBe("No answer in time");
    expect(reasonOf("x".repeat(400))).toHaveLength(120);
  });

  it("never asks about whoever runs the tests, and reads an empty folder as signed out", async () => {
    delete process.env.CLAUDE_CONFIG_DIR;
    expect(await claudeSignIn(says(IN))).toBeNull();
    // A folder with nothing in it: the real program answers that nobody is signed in.
    process.env.CLAUDE_CONFIG_DIR = mkdtempSync(join(tmp, "claude-"));
    expect(await claudeSignIn()).toBeNull();
  }, 20_000);

  it("keeps the answer for a while, and asks again once it is told to forget", async () => {
    process.env.CLAUDE_CONFIG_DIR = mkdtempSync(join(tmp, "claude-"));
    expect(await claudeSignIn(says(IN))).toEqual({ how: "subscription", plan: "Max" });
    expect(await claudeSignIn(says(OUT, 1))).toEqual({ how: "subscription", plan: "Max" });
    forgetClaudeSignIn();
    expect(await claudeSignIn(says(OUT, 1))).toBeNull();
  });

  it("says why when the model does not answer", async () => {
    expect(await claudeReplies(undefined, says("ready"))).toEqual({ ok: true });
    expect(await claudeReplies(undefined, says("Not logged in · Please run /login", 1))).toEqual({ ok: false, reason: "Not logged in · Please run /login" });
    expect(await claudeReplies(undefined, null)).toEqual({ ok: false, reason: "Claude Code is missing" });
  });

  it("runs Claude Code's own login or logout on a terminal, without a key in its environment", async () => {
    process.env.ANTHROPIC_API_KEY = "sk-ant-test-not-passed-on";
    process.env.CLAUDE_CONFIG_DIR = mkdtempSync(join(tmp, "claude-"));
    const server = createServer((_req, res) => res.writeHead(404).end());
    const close = attachClaudeTerminal(server, () => ["/bin/sh", "-c", 'printf "claude %s %s %s key=[%s]" "$1" "$2" "$3" "$ANTHROPIC_API_KEY"', "sh"]);
    const port = await new Promise<number>((resolve) => server.listen(0, "127.0.0.1", () => resolve((server.address() as AddressInfo).port)));
    const run = async (query: string) => {
      const ws = new WebSocket(`ws://127.0.0.1:${port}/api/claude/terminal${query}`, { origin: "http://localhost:5173" });
      let text = "";
      ws.on("message", (data, binary) => { if (binary) text += data.toString(); });
      await new Promise<void>((r) => ws.on("close", () => r()));
      return text;
    };
    expect(await claudeSignIn(says(IN))).toEqual({ how: "subscription", plan: "Max" });
    expect(await run("")).toContain("claude auth login --claudeai key=[]");
    // The terminal ended, so what was known is asked again.
    expect(await claudeSignIn(says(OUT, 1))).toBeNull();
    expect(await run("?do=console")).toContain("claude auth login --console key=[]");
    expect(await run("?do=out")).toContain("claude auth logout  key=[]");
    close();
    server.close();
  });
});

describe("setup, a step at a time", () => {
  const was = { home: process.env.EGG_HOME, config: process.env.EGG_CONFIG_DIR };
  let daemon: { port: number; close: () => Promise<void> };
  let config: typeof import("../src/config.ts");
  let onboarding: typeof import("../src/onboarding.ts");

  beforeAll(async () => {
    process.env.EGG_HOME = join(tmp, "eggs");
    process.env.EGG_CONFIG_DIR = join(tmp, "config");
    config = await import("../src/config.ts");
    // Were the folders read before they were named, this would be writing to staging's own.
    if (config.CONFIG_DIR !== join(tmp, "config") || config.EGGS_HOME !== join(tmp, "eggs")) throw new Error("the test's folders were not taken");
    onboarding = await import("../src/onboarding.ts");
    const { App } = await import("../src/app.ts");
    const { startDaemon } = await import("../src/main.ts");
    const { FakeDriver } = await import("../src/runs/fake.ts");
    const port = await new Promise<number>((resolve) => { const s = createServer(); s.listen(0, "127.0.0.1", () => { const p = (s.address() as AddressInfo).port; s.close(() => resolve(p)); }); });
    daemon = await startDaemon({ app: new App({ driver: new FakeDriver() }), port });
  }, 60_000);
  afterAll(async () => {
    await daemon?.close();
    if (was.home === undefined) delete process.env.EGG_HOME; else process.env.EGG_HOME = was.home;
    if (was.config === undefined) delete process.env.EGG_CONFIG_DIR; else process.env.EGG_CONFIG_DIR = was.config;
  });

  const ask = async <T>(path: string, body?: unknown): Promise<{ status: number; body: T }> => {
    const res = await fetch(`http://127.0.0.1:${daemon.port}${path}`, body === undefined ? {} : { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    return { status: res.status, body: (await res.json()) as T };
  };
  type State = { step: number; model: string; ears: string; openai: boolean; anthropic: boolean; workspace: string | null; name: string | null; claude: { installed: boolean; signIn: unknown } };
  type Status = { egg: string | null; onboarding: boolean };

  it("links the Opal account before any workspace exists and keeps it for a new App", async () => {
    expect((await ask<Status>("/api/status")).body.egg).toBeNull();
    expect((await ask("/api/account")).body).toEqual({ network: null, account: null });
    expect((await ask("/api/account/sign-in", {})).status).toBe(409);
    const account = { id: "a_first", name: "Ada" };
    let linked = false;
    const worker = createServer(async (req, res) => {
      let raw = "";
      for await (const chunk of req) raw += chunk;
      const body = JSON.parse(raw);
      res.setHeader("content-type", "application/json");
      if (req.url === "/account/link") {
        expect(body.secret).toMatch(/^[a-f0-9]{64}$/);
        res.end(JSON.stringify({ code: "first-link" }));
      } else if (req.url === "/account/link/take") {
        expect(body).toMatchObject({ code: "first-link", grant: "grant" });
        linked = true;
        res.end(JSON.stringify({ token: "test-session", account }));
      } else res.writeHead(404).end();
    });
    const port = await new Promise<number>((resolve) => worker.listen(0, "127.0.0.1", () => resolve((worker.address() as AddressInfo).port)));
    config.saveKeys({ networkUrl: `http://127.0.0.1:${port}` });
    try {
      const start = await ask<{ url: string }>("/api/account/sign-in", {});
      expect(start.body.url).toBe(`http://127.0.0.1:${port}/account/link?code=first-link`);
      const back = await fetch(`http://127.0.0.1:${daemon.port}/api/account/linked?code=first-link&grant=grant`);
      expect(back.status).toBe(200);
      expect(await back.text()).toContain("Linked. Back to Opal.");
      expect(linked).toBe(true);
      expect((await ask<{ account: unknown }>("/api/account")).body.account).toEqual(account);
      const { App } = await import("../src/app.ts");
      expect(new App().network.account).toEqual(account);
      expect((await ask<Status>("/api/status")).body.egg).toBeNull();
      await ask("/api/account/sign-out", {});
      expect(config.loadKeys().networkToken).toBe("");
    } finally {
      rmSync(join(tmp, "config", "keys.json"), { force: true });
      await new Promise<void>((resolve) => worker.close(() => resolve()));
    }
  });

  it("chooses a subscription that is signed in first, either maker's, and paying by use last", () => {
    const max = { how: "subscription", plan: "Max" } as const, paid = { how: "console", plan: null } as const;
    expect(onboarding.firstModel(null, false)).toBe("claude");
    expect(onboarding.firstModel(max, false)).toBe("claude");
    expect(onboarding.firstModel(null, true)).toBe("chatgpt");
    expect(onboarding.firstModel(paid, true)).toBe("chatgpt");
    expect(onboarding.firstModel(max, true)).toBe("claude");
    expect(onboarding.firstModel(max, true, true)).toBe("chatgpt");
    expect(onboarding.firstModel(paid, false)).toBe("console");
  });

  it("begins with nothing, and keeps the step and the choices as they are made", async () => {
    expect((await ask<Status>("/api/status")).body).toMatchObject({ egg: null, onboarding: false });
    const first = (await ask<State>("/api/onboarding")).body;
    expect(first).toMatchObject({ step: 0, model: "claude", workspace: null, openai: false, claude: { installed: true, signIn: null } });

    expect((await ask<State>("/api/onboarding", { model: "chatgpt" })).body).toMatchObject({ step: 0, model: "chatgpt" });
    expect(config.loadSettings().agent).toBe("codex");
    expect((await ask<State>("/api/onboarding", { model: "console", step: 1, ears: "local" })).body).toMatchObject({ step: 1, model: "console", ears: "local" });
    expect(config.loadSettings()).toMatchObject({ agent: "claude", ears: "local", onboarding: { step: 1, model: "console" } });
    // A page loaded again is still in setup, with no workspace yet.
    expect((await ask<Status>("/api/status")).body).toMatchObject({ egg: null, onboarding: true });

    expect((await ask<State>("/api/onboarding", { step: 99 })).body.step).toBe(3);
    expect((await ask("/api/onboarding", { model: "llama" })).status).toBe(400);
    expect((await ask("/api/onboarding", { ears: "whale" })).status).toBe(400);
  });

  it("keeps an OpenAI key only once OpenAI has taken it", async () => {
    expect((await ask("/api/onboarding/openai", { key: "hello" })).body).toEqual({ ok: false, reason: "That is not an OpenAI key" });
    expect(existsSync(join(tmp, "config", "keys.json"))).toBe(false);
    const key = "sk-test-0123456789abcdefghij";
    const seen: string[] = [];
    const answers = (status: number): typeof fetch => async (url, init) => { seen.push(`${String(url)} ${new Headers(init?.headers).get("authorization")}`); return new Response("{}", { status }); };
    expect(await onboarding.openaiTakes(key, answers(200))).toEqual({ ok: true });
    expect(seen).toEqual([`https://api.openai.com/v1/models Bearer ${key}`]);
    expect(await onboarding.openaiTakes(key, answers(401))).toEqual({ ok: false, reason: "OpenAI did not accept that key" });
    expect(await onboarding.openaiTakes(key, answers(500))).toEqual({ ok: false, reason: "OpenAI answered 500" });
    expect(await onboarding.openaiTakes(key, async () => { throw new Error("offline"); })).toEqual({ ok: false, reason: "Could not reach OpenAI" });
  });

  it("keeps an Anthropic key only once Anthropic has taken it", async () => {
    expect((await ask("/api/onboarding/anthropic", { key: "sk-test-0123456789abcdefghij" })).body).toEqual({ ok: false, reason: "That is not an Anthropic key" });
    const key = "sk-ant-test-0123456789abcdef";
    const seen: string[] = [];
    const answers = (status: number): typeof fetch => async (url, init) => { seen.push(`${String(url)} ${new Headers(init?.headers).get("x-api-key")}`); return new Response("{}", { status }); };
    expect(await onboarding.anthropicTakes(key, answers(200))).toEqual({ ok: true });
    expect(seen).toEqual([`https://api.anthropic.com/v1/models ${key}`]);
    expect(await onboarding.anthropicTakes(key, answers(401))).toEqual({ ok: false, reason: "Anthropic did not accept that key" });
    expect(await onboarding.anthropicTakes(key, answers(429))).toEqual({ ok: false, reason: "Anthropic says this key is at its limit" });
    expect(await onboarding.anthropicTakes(key, async () => { throw new Error("offline"); })).toEqual({ ok: false, reason: "Could not reach Anthropic" });
  });

  it("thinks on a saved key on the API card, and keeps keys away from a subscription", async () => {
    const env = process.env.OPENAI_API_KEY;
    delete process.env.OPENAI_API_KEY;
    const { keyEnv, keyedAgent } = await import("../src/runs/by-key.ts");
    const anthropic = "sk-ant-test-0123456789abcdef", openai = "sk-test-0123456789abcdefghij";
    try {
      expect([keyedAgent({}), keyedAgent({ openai }), keyedAgent({ anthropic, openai })]).toEqual(["claude", "codex", "claude"]);
      config.saveKeys({ openai });
      expect((await ask<State>("/api/onboarding", { model: "console" })).body).toMatchObject({ model: "console", openai: true, anthropic: false });
      expect(config.loadSettings()).toMatchObject({ byKey: true, agent: "codex" });
      expect([keyEnv("codex"), keyEnv("claude")]).toEqual([{ OPENAI_API_KEY: openai, CODEX_API_KEY: openai }, {}]);
      config.saveKeys({ anthropic });
      await ask("/api/onboarding", { model: "console" });
      expect(config.loadSettings().agent).toBe("claude");
      expect(keyEnv("claude")).toEqual({ ANTHROPIC_API_KEY: anthropic });
      await ask("/api/onboarding", { model: "claude" });
      expect(config.loadSettings().byKey).toBe(false);
      expect([keyEnv("codex"), keyEnv("claude")]).toEqual([{}, {}]);
    } finally {
      rmSync(join(tmp, "config", "keys.json"), { force: true });
      if (env !== undefined) process.env.OPENAI_API_KEY = env;
    }
  });

  it("makes the workspace unasked, and stays in setup until the owner is named", async () => {
    const made = (await ask<Status>("/api/onboarding/workspace", {})).body;
    expect(made).toMatchObject({ egg: onboarding.FIRST_WORKSPACE, onboarding: true });
    expect(existsSync(join(tmp, "eggs", onboarding.FIRST_WORKSPACE, "definition", "egg.json"))).toBe(true);
    // Asked twice, there is still the one.
    expect((await ask<Status>("/api/onboarding/workspace", {})).body.egg).toBe(onboarding.FIRST_WORKSPACE);
    expect((await ask<State>("/api/onboarding")).body).toMatchObject({ step: 3, workspace: onboarding.FIRST_WORKSPACE });
    expect((await ask("/api/onboarding/reply", {})).body).toEqual({ ok: true });

    expect((await ask("/api/onboarding/finish", { name: "  " })).status).toBe(400);
    expect((await ask("/api/onboarding/finish", { name: "Ada", theme: { accent: "teal" } })).status).toBe(400);
    const look = { accent: "green", mode: "dark", type: "serif", density: "compact" };
    expect((await ask<Status>("/api/onboarding/finish", { name: " Ada ", theme: look })).body).toMatchObject({ egg: onboarding.FIRST_WORKSPACE, onboarding: false });
    const egg = JSON.parse(readFileSync(join(tmp, "eggs", onboarding.FIRST_WORKSPACE, "definition", "egg.json"), "utf8")) as { theme: unknown };
    expect(egg.theme).toMatchObject(look);
    expect((await ask<{ name: string }>("/api/you")).body.name).toBe("Ada");
    const saved = JSON.parse(readFileSync(join(tmp, "config", "settings.json"), "utf8")) as Record<string, unknown>;
    expect(saved.owner).toBe("Ada");
    expect("onboarding" in saved).toBe(false);
  }, 60_000);
});
