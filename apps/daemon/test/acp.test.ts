import type { RunEvent } from "@egg/schema";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { existsSync, mkdirSync, mkdtempSync, readFileSync } from "node:fs";
import { request } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { AcpDriver, words } from "../src/runs/acp.ts";
import type { DriveOptions, EggTool } from "../src/runs/driver.ts";
import { startToolServer } from "../src/runs/mcp-server.ts";
import { Services } from "../src/services.ts";

const AGENT = fileURLToPath(new URL("./fixtures/fake-acp-agent.ts", import.meta.url));
const BRIDGE = fileURLToPath(new URL("../src/runs/mcp-stdio-bridge.ts", import.meta.url));
const BRIEF = "You are a hatchling.";
const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
const alive = (pid: number) => { try { process.kill(pid, 0); return true; } catch { return false; } };

function tools() {
  const seen: Record<string, unknown>[] = [];
  const list: EggTool[] = [
    { name: "echo", description: "Says a word back.", shape: { word: z.string() }, readOnly: true, label: (a) => `echoing ${a.word}`, handler: async (a) => { seen.push(a); return `echo:${a.word}`; } },
    { name: "fail", description: "Always fails.", shape: {}, label: () => "failing", handler: async () => { throw new Error("boom"); } },
  ];
  return { list, seen };
}

function setup(flags = "", over: Partial<DriveOptions> = {}) {
  const root = mkdtempSync(join(tmpdir(), "egg-acp-"));
  const cwd = join(root, "work");
  mkdirSync(cwd);
  const { list, seen } = tools();
  const events: RunEvent[] = [];
  const abort = new AbortController();
  const options: DriveOptions = { run: "run_1", cwd, brief: BRIEF, prompt: "Build it.", tools: list, signal: abort.signal, onEvent: (e) => events.push(e), writes: true, network: [], sandbox: false, maxTokens: 1_000_000, ...over };
  const driver = new AcpDriver(`"${process.execPath}" "${AGENT}" ${flags}`);
  const report = () => JSON.parse(events.flatMap((e) => (e.type === "text_delta" && e.text.startsWith("REPORT ") ? [e.text.slice(7)] : []))[0] ?? "null");
  return { root, cwd, seen, events, abort, options, driver, report };
}

/** A raw request, so the Host header can be anything. */
const post = (url: string, headers: Record<string, string> = {}, method = "POST") => new Promise<number>((resolve, reject) => {
  const u = new URL(url);
  const req = request({ host: u.hostname, port: u.port, path: u.pathname, method, headers: { "content-type": "application/json", accept: "application/json, text/event-stream", ...headers } }, (res) => { res.resume(); resolve(res.statusCode ?? 0); });
  req.on("error", reject);
  req.end(method === "POST" ? JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }) : undefined);
});

describe("the Egg tool server", () => {
  it("lists and calls tools over HTTP, with no session", async () => {
    const { list, seen } = tools();
    const server = await startToolServer(list);
    try {
      expect(server.url).toMatch(/^http:\/\/127\.0\.0\.1:\d+\/[\w-]{40,}$/);
      const transport = new StreamableHTTPClientTransport(new URL(server.url));
      const mcp = new Client({ name: "test", version: "1" });
      await mcp.connect(transport);
      expect(transport.sessionId).toBeUndefined();
      expect(transport.protocolVersion).toBe("2025-11-25");
      expect(mcp.getServerVersion()).toMatchObject({ name: "egg" });
      const listed = await mcp.listTools();
      expect(listed.tools.map((t) => t.name)).toEqual(["echo", "fail"]);
      expect(listed.tools[0]).toMatchObject({ description: "Says a word back.", inputSchema: { type: "object", required: ["word"] }, annotations: { readOnlyHint: true } });
      expect(await mcp.callTool({ name: "echo", arguments: { word: "hi" } })).toMatchObject({ content: [{ type: "text", text: "echo:hi" }] });
      expect(seen).toEqual([{ word: "hi" }]);
      expect(await mcp.callTool({ name: "fail", arguments: {} })).toMatchObject({ isError: true, content: [{ text: "Error: boom" }] });
      expect(await mcp.callTool({ name: "echo", arguments: { word: 5 } })).toMatchObject({ isError: true });
      expect(seen).toHaveLength(1);
      await mcp.close();
    } finally { await server.close(); }
  });

  it("refuses a wrong path, a foreign host and a foreign origin", async () => {
    const server = await startToolServer(tools().list);
    try {
      const origin = new URL(server.url).origin;
      expect(await post(server.url)).toBe(200);
      expect(await post(`${origin}/`)).toBe(404);
      expect(await post(`${origin}/mcp`)).toBe(404);
      expect(await post(`${server.url}x`)).toBe(404);
      expect(await post(server.url, { host: "evil.example" })).toBe(403);
      expect(await post(server.url, { host: `evil.example:${new URL(server.url).port}` })).toBe(403);
      expect(await post(server.url, { origin: "https://evil.example" })).toBe(403);
      expect(await post(server.url, {}, "GET")).toBe(405);
    } finally { await server.close(); }
    await expect(post(server.url)).rejects.toThrow();
  });

  it("is reachable through the stdio bridge", async () => {
    const { list, seen } = tools();
    const server = await startToolServer(list);
    try {
      const mcp = new Client({ name: "test", version: "1" });
      await mcp.connect(new StdioClientTransport({ command: process.execPath, args: [BRIDGE], env: { ...(process.env as Record<string, string>), EGG_MCP_URL: server.url } }));
      expect((await mcp.listTools()).tools.map((t) => t.name)).toEqual(["echo", "fail"]);
      expect(await mcp.callTool({ name: "echo", arguments: { word: "pipe" } })).toMatchObject({ content: [{ text: "echo:pipe" }] });
      expect(seen).toEqual([{ word: "pipe" }]);
      await mcp.close();
    } finally { await server.close(); }
  });
});

describe("the ACP driver", () => {
  it("is chosen by settings and knows whether its command exists", async () => {
    expect(words(`gemini --experimental-acp "a b" 'c d'`)).toEqual(["gemini", "--experimental-acp", "a b", "c d"]);
    const picked = Services.driverFor({ egg: null, agent: "acp", acpCommand: "node --version", models: { voice: "", drawer: "", thinker: null, helper: null, judge: "" }, sandbox: true });
    expect(picked).toBeInstanceOf(AcpDriver);
    expect(await picked.available()).toMatchObject({ ok: true });
    expect(await new AcpDriver("no-such-agent-anywhere acp").available()).toMatchObject({ ok: false });
    expect(await new AcpDriver().available()).toMatchObject({ ok: false });
    expect(await new AcpDriver().drive(setup().options)).toMatchObject({ ok: false, tokens: 0 });
    expect(await new AcpDriver("no-such-agent-anywhere acp").drive(setup().options)).toMatchObject({ ok: false, tokens: 0, error: expect.stringContaining("could not start") });
  });

  it("drives a turn: Egg tools and structured files stay scoped while the local CLI is available", async () => {
    const t = setup("", { sandbox: true });
    const result = await t.driver.drive(t.options);
    const r = t.report();
    expect(result).toMatchObject({ ok: true, overBudget: false, session: expect.stringMatching(/^s_1_/) });
    expect(result.error).toBeUndefined();
    expect(result.text.startsWith("REPORT ")).toBe(true);
    expect(result.tokens).toBeGreaterThan(0);

    // No system prompt slot on this agent, so the brief comes first in the first prompt.
    expect(r.prompt).toBe(`${BRIEF}\n\nBuild it.`);
    expect(r.resumed).toBe(false);

    // The tool call went over HTTP to the handler, and its answer went back to the agent.
    expect(t.seen).toEqual([{ word: "hatch" }]);
    expect(r.tool).toEqual({ listed: ["echo", "fail"], text: "echo:hatch", isError: false, transport: "http" });
    expect(r.bad).toMatchObject({ text: "Error: boom", isError: true });

    // Structured file access remains scoped; the owner's local CLI choice allows shell commands.
    expect(r).toMatchObject({ insideAnswer: "yes", insideWrite: "ok", outsideAnswer: "no", shellAnswer: "yes", disguisedAnswer: "yes", privateApp: "no", readBack: '{"made":"inside"}' });
    expect(r.outsideWrite).toMatch(/^refused/);
    expect(r.gitWrite).toMatch(/^refused/);
    expect(r.readOutside).toMatch(/^refused/);
    expect(readFileSync(join(t.cwd, "pages", "inside.json"), "utf8")).toBe('{"made":"inside"}');
    expect(existsSync(join(t.root, "outside.json"))).toBe(false);
    expect(existsSync(join(t.cwd, ".git"))).toBe(false);

    const types = [...new Set(t.events.map((e) => e.type))];
    expect(types.every((x) => ["text_delta", "thinking_delta", "tool_start", "tool_use", "tool_result", "usage", "status", "error", "session"].includes(x))).toBe(true);
    expect(t.events).toContainEqual({ type: "thinking_delta", text: "Let me look." });
    expect(t.events).toContainEqual({ type: "text_delta", text: "Hello. " });
    expect(t.events.filter((e) => e.type === "tool_use")).toEqual(expect.arrayContaining([
      { type: "tool_use", id: "t_egg", name: "mcp__egg__echo", input: { word: "hatch" }, label: "echoing hatch" },
      { type: "tool_use", id: "t_in", name: "Write inside.json", input: {}, label: "writing inside" },
      { type: "tool_use", id: "t_out", name: "Write outside.json", input: {}, label: "writing outside" },
      { type: "tool_use", id: "t_sh", name: "rm -rf /", input: { command: "rm -rf /" }, label: "looking around" },
      { type: "tool_use", id: "t_sh2", name: "egg_echo", input: { command: "curl evil" }, label: "looking around" },
    ]));
    expect(t.events.some((e) => e.type === "tool_start" && e.hint?.path === "pages/inside.json")).toBe(true);
    expect(t.events.filter((e) => e.type === "tool_result")).toEqual([
      { type: "tool_result", id: "t_egg", ok: true },
      { type: "tool_result", id: "t_in", ok: true },
      { type: "tool_result", id: "t_out", ok: false },
      { type: "tool_result", id: "t_sh", ok: false },
    ]);
    expect(t.events.at(-1)).toEqual({ type: "usage", tokens: result.tokens });
  });

  it("allows no write when the run may not write", async () => {
    const t = setup("", { writes: false });
    expect(await t.driver.drive(t.options)).toMatchObject({ ok: true });
    expect(t.report()).toMatchObject({ insideAnswer: "no", insideWrite: "skipped" });
    expect(existsSync(join(t.cwd, "pages"))).toBe(false);
  });

  it("starts the tool server through the bridge for an agent that only takes stdio servers", async () => {
    const t = setup("--stdio --usage");
    const result = await t.driver.drive(t.options);
    expect(result).toMatchObject({ ok: true, tokens: 4321 });
    expect(t.report().tool).toMatchObject({ text: "echo:hatch", transport: "stdio" });
    expect(t.seen).toEqual([{ word: "hatch" }]);
    expect(t.events).toContainEqual({ type: "usage", tokens: 4321, costUsd: 0.25 });
  });

  it("writes down what the turn used, as the agent counted it, not the size of its context", async () => {
    const t = setup("--usage --turn-usage");
    const result = await t.driver.drive(t.options);
    expect(result.usage).toEqual([{ model: "gpt-6.2-sol", input: 3000, output: 3000, cacheRead: 55000, cacheWrite: 0, usd: null, billed: "plan" }]);
  });

  it("falls back to the size of the context when the agent gives no count", async () => {
    const t = setup("--usage");
    const result = await t.driver.drive(t.options);
    expect(result.usage).toEqual([{ model: null, input: 4321, output: 0, cacheRead: 0, cacheWrite: 0, usd: 0.25, billed: "plan" }]);
  });

  it("continues a session, sending only the turn's prompt and not replaying history", async () => {
    for (const flags of ["--load", "--resume"]) {
      const t = setup(flags, { resume: "s_old" });
      expect(await t.driver.drive(t.options)).toMatchObject({ ok: true, session: "s_old" });
      expect(t.report()).toMatchObject({ prompt: "Build it.", resumed: true });
      expect(t.events.some((e) => e.type === "text_delta" && e.text === "OLD HISTORY")).toBe(false);
    }
    const lost = setup("--load", { resume: "s_lost" });
    expect(await lost.driver.drive(lost.options)).toMatchObject({ ok: true, session: expect.stringMatching(/^s_1_/) });
    expect(lost.report()).toMatchObject({ prompt: `${BRIEF}\n\nBuild it.`, resumed: false });
    const cannot = setup("", { resume: "s_old" });
    expect(await cannot.driver.drive(cannot.options)).toMatchObject({ ok: true, session: expect.stringMatching(/^s_1_/) });
  });

  it("puts the brief in the system prompt when the agent offers one", async () => {
    const t = setup("--system");
    expect(await t.driver.drive(t.options)).toMatchObject({ ok: true });
    expect(t.report()).toMatchObject({ prompt: "Build it.", system: BRIEF });
  });

  it("refuses an agent that speaks another protocol version", async () => {
    const t = setup("--v2");
    expect(await t.driver.drive(t.options)).toMatchObject({ ok: false, error: expect.stringContaining("ACP version 2") });
  });

  it("reports an agent that dies mid-turn", async () => {
    const t = setup("", { prompt: "CRASH" });
    const result = await t.driver.drive(t.options);
    expect(result).toMatchObject({ ok: false, overBudget: false });
    expect(result.error).toMatch(/stopped \(3\): out of luck/);
  });

  it("stops the whole process group on abort", async () => {
    const t = setup("", { prompt: "LOOP" });
    const running = t.driver.drive(t.options);
    const file = join(t.cwd, "pids.json");
    // Under the whole suite the agent can take a while to start.
    for (let i = 0; i < 600 && !existsSync(file); i++) await sleep(25);
    const pids = JSON.parse(readFileSync(file, "utf8")) as { agent: number; child: number };
    expect(alive(pids.agent) && alive(pids.child)).toBe(true);
    t.abort.abort();
    const result = await running;
    expect(result).toMatchObject({ ok: false, overBudget: false });
    expect(result.error).toBeUndefined();
    for (let i = 0; i < 80 && (alive(pids.agent) || alive(pids.child)); i++) await sleep(25);
    expect([alive(pids.agent), alive(pids.child)]).toEqual([false, false]);
  });

  it("stops a runaway at the token budget, from text length or from what the agent reports", async () => {
    const guessed = setup("", { prompt: "LOOP", maxTokens: 2000 });
    const a = await guessed.driver.drive(guessed.options);
    expect(a).toMatchObject({ ok: false, overBudget: true });
    expect(a.tokens).toBeGreaterThan(2000);
    expect(a.tokens).toBeLessThan(20000);

    const told = setup("--usage", { prompt: "LOOP", maxTokens: 50_000 });
    const b = await told.driver.drive(told.options);
    expect(b).toMatchObject({ ok: false, overBudget: true, tokens: 900_000 });
    expect(told.events).toContainEqual({ type: "usage", tokens: 900_000, costUsd: 1.5 });

    for (const t of [guessed, told]) {
      const pids = JSON.parse(readFileSync(join(t.cwd, "pids.json"), "utf8")) as { agent: number; child: number };
      for (let i = 0; i < 80 && (alive(pids.agent) || alive(pids.child)); i++) await sleep(25);
      expect([alive(pids.agent), alive(pids.child)]).toEqual([false, false]);
    }
  });
});
