// A scripted ACP agent for tests, run with `node`. It is the agent side of the same SDK the driver uses.
// On a prompt it streams text, calls an Egg tool through the tool server it was handed, asks permission for a
// write inside its folder, a write outside it and a shell command, uses the client's file methods, and ends its
// turn with a report of what it saw. A prompt containing LOOP makes it start a child process and never stop. One containing CRASH makes it die.
// A prompt containing DIFF makes it report its own edits as diffs, call the card tool, and report its environment.
// Flags: --stdio (takes only tool servers it starts itself), --load, --resume, --system, --usage, --turn-usage, --v2, --effort.
import { agent, methods, ndJsonStream, PROTOCOL_VERSION, type McpServer, type PermissionOption, type SessionUpdate, type ToolCallUpdate } from "@agentclientprotocol/sdk";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { spawn } from "node:child_process";
import { writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { Readable, Writable } from "node:stream";

const flag = (name: string) => process.argv.includes(`--${name}`);
type Session = { cwd: string; servers: McpServer[]; system: string | null; resumed: boolean; cancelled: boolean };
const sessions = new Map<string, Session>();
const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
let unloaded = false;
const configured: { configId: string; value: unknown }[] = [];

const OPTIONS: PermissionOption[] = [
  { optionId: "yes", name: "Allow", kind: "allow_once" },
  { optionId: "always", name: "Always allow", kind: "allow_always" },
  { optionId: "no", name: "Reject", kind: "reject_once" },
];

async function callEggTool(server: McpServer, name: string, args: Record<string, unknown>) {
  const transport = "url" in server
    ? new StreamableHTTPClientTransport(new URL(server.url))
    : new StdioClientTransport({ command: server.command, args: server.args, env: { ...(process.env as Record<string, string>), ...Object.fromEntries(server.env.map((e) => [e.name, e.value])) } });
  const mcp = new Client({ name: "fake-agent", version: "1" });
  await mcp.connect(transport);
  const listed = (await mcp.listTools()).tools.map((t) => t.name);
  const result = await mcp.callTool({ name, arguments: args });
  await mcp.close();
  return { listed, text: (result.content as { text: string }[])[0]?.text ?? "", isError: !!result.isError, transport: "url" in server ? "http" : "stdio" };
}

const session = (id: string, cwd: string, servers: McpServer[], system: unknown, resumed: boolean) => {
  const text = (system as { content?: { text?: string }[] } | null | undefined)?.content?.[0]?.text ?? null;
  sessions.set(id, { cwd, servers, system: text, resumed, cancelled: false });
};

/** The settings a session offers: with --effort, a thinking level from low to xhigh. */
const offers = () => (flag("effort") ? { configOptions: [{ id: "reasoning_effort", name: "Effort", category: "thought_level", type: "select" as const, currentValue: "xhigh", options: ["low", "medium", "high", "xhigh"].map((value) => ({ value, name: value })) }] } : {});

const app = agent({ name: "fake-acp-agent" })
  .onRequest(methods.agent.initialize, () => ({
    protocolVersion: flag("v2") ? 2 : PROTOCOL_VERSION,
    agentInfo: { name: "fake-acp-agent", version: "1" },
    agentCapabilities: {
      loadSession: flag("load"),
      mcpCapabilities: { http: !flag("stdio") },
      sessionCapabilities: { ...(flag("close") ? { close: {} } : {}), ...(flag("resume") ? { resume: {} } : {}), ...(flag("system") ? { systemPrompt: {} } : {}) },
    },
  }))
  .onRequest(methods.agent.session.new, ({ params }) => {
    const id = `s_${sessions.size + 1}_${process.pid}`;
    session(id, params.cwd, params.mcpServers, params.systemPrompt, false);
    return { sessionId: id, ...offers() };
  })
  .onRequest(methods.agent.session.close, ({ params }) => {
    unloaded = true;
    sessions.delete(params.sessionId);
    return {};
  })
  .onRequest(methods.agent.session.setConfigOption, ({ params }) => {
    configured.push({ configId: params.configId, value: params.value });
    return { configOptions: [] };
  })
  .onRequest(methods.agent.session.load, async ({ params, client }) => {
    if (params.sessionId === "s_lost") throw new Error("no such session");
    session(params.sessionId, params.cwd, params.mcpServers, params.systemPrompt, true);
    // Loading replays history. The driver must not take this for the new turn.
    await client.notify(methods.client.session.update, { sessionId: params.sessionId, update: { sessionUpdate: "agent_message_chunk", content: { type: "text", text: "OLD HISTORY" } } });
    return {};
  })
  .onRequest(methods.agent.session.resume, ({ params }) => {
    if (unloaded && flag("crash-on-resume")) process.exit(3);
    session(params.sessionId, params.cwd, params.mcpServers ?? [], params.systemPrompt, true);
    return offers();
  })
  .onNotification(methods.agent.session.cancel, ({ params }) => {
    const s = sessions.get(params.sessionId);
    if (s) s.cancelled = true;
  })
  .onRequest(methods.agent.session.prompt, async ({ params, client }) => {
    const s = sessions.get(params.sessionId)!;
    const id = params.sessionId;
    const prompt = params.prompt.map((b) => (b.type === "text" ? b.text : "")).join("");
    const say = (update: SessionUpdate) => client.notify(methods.client.session.update, { sessionId: id, update });
    const text = (t: string) => say({ sessionUpdate: "agent_message_chunk", content: { type: "text", text: t } });
    const permission = async (toolCall: ToolCallUpdate) => {
      const r = await client.request(methods.client.session.requestPermission, { sessionId: id, toolCall, options: OPTIONS });
      return r.outcome.outcome === "selected" ? r.outcome.optionId : "cancelled";
    };
    const attempt = async (work: () => Promise<unknown>) => { try { await work(); return "ok"; } catch (e) { return `refused: ${(e as Error).message}`; } };

    if (prompt.includes("PING")) {
      const reply = await callEggTool(s.servers[0]!, "card", { kind: "note", title: "Ping" });
      await text(JSON.stringify({ pid: process.pid, reply: reply.text, resumed: s.resumed, server: s.servers[0] }));
      return { stopReason: "end_turn" as const };
    }
    if (prompt.includes("DIFF")) {
      const page = (name: string) => join(s.cwd, "pages", `${name}.json`);
      await say({ sessionUpdate: "tool_call", toolCallId: "t_edit", title: "Edit files", kind: "edit", status: "in_progress", content: [
        { type: "diff", path: page("p_new"), oldText: null, newText: '{"id":"p_new","title":"New"}' },
        { type: "diff", path: page("p_old"), oldText: '"title":"Old"', newText: '"title":"Older"' },
        { type: "diff", path: page("p_old"), oldText: '"icon":"a"', newText: '"icon":"b"' },
        { type: "diff", path: page("p_gone"), oldText: "{}", newText: "", _meta: { kind: "delete" } },
        { type: "diff", path: resolve(s.cwd, "..", "outside.json"), oldText: null, newText: "{}" },
      ] });
      await say({ sessionUpdate: "tool_call_update", toolCallId: "t_edit", status: "completed", content: [{ type: "diff", path: page("p_new"), oldText: null, newText: "{}" }] });
      await say({ sessionUpdate: "tool_call", toolCallId: "t_card", title: "mcp.egg.card", kind: "execute", status: "in_progress", rawInput: { server: "egg", tool: "card", arguments: { kind: "note", title: "Plan" } } });
      await say({ sessionUpdate: "tool_call_update", toolCallId: "t_card", status: "completed" });
      await text(`REPORT ${JSON.stringify({ system: s.system, mode: process.env.INITIAL_AGENT_MODE ?? null, config: process.env.CODEX_CONFIG ?? null, configured })}`);
      return { stopReason: "end_turn" as const };
    }
    if (prompt.includes("CRASH")) { process.stderr.write("out of luck\n"); process.exit(3); }
    if (prompt.includes("LOOP")) {
      // A child in the same process group, so the test can see that stopping the run stops it too.
      const child = spawn(process.execPath, ["-e", "setInterval(() => {}, 1000)"], { stdio: "ignore" });
      writeFileSync(join(s.cwd, "pids.json"), JSON.stringify({ agent: process.pid, child: child.pid }));
      if (flag("usage")) await say({ sessionUpdate: "usage_update", used: 900000, size: 1000000, cost: { amount: 1.5, currency: "USD" } });
      for (;;) { await text("x".repeat(400)); await sleep(5); }
    }

    await say({ sessionUpdate: "agent_thought_chunk", content: { type: "text", text: "Let me look." } });
    await text("Hello. ");

    // 1. An Egg tool, through the tool server from session setup. The arguments arrive a moment after the call.
    await say({ sessionUpdate: "tool_call", toolCallId: "t_egg", title: "echo (egg MCP Server)", name: "egg_echo", kind: "other", status: "pending" });
    await say({ sessionUpdate: "tool_call_update", toolCallId: "t_egg", status: "in_progress", rawInput: { word: "hatch" } });
    const tool = await callEggTool(s.servers[0]!, "echo", { word: "hatch" });
    await say({ sessionUpdate: "tool_call_update", toolCallId: "t_egg", status: "completed", content: [{ type: "content", content: { type: "text", text: tool.text } }] });
    const bad = await callEggTool(s.servers[0]!, "fail", {});

    // 2. A write inside the folder: ask, then write through the client.
    const inside = join(s.cwd, "pages", "inside.json");
    await say({ sessionUpdate: "tool_call", toolCallId: "t_in", title: "Write inside.json", kind: "edit", status: "pending", locations: [{ path: inside }] });
    const insideAnswer = await permission({ toolCallId: "t_in", kind: "edit", content: [{ type: "diff", path: inside, newText: "{}" }] });
    const insideWrite = insideAnswer === "yes" ? await attempt(() => client.request(methods.client.fs.writeTextFile, { sessionId: id, path: inside, content: '{"made":"inside"}' })) : "skipped";
    await say({ sessionUpdate: "tool_call_update", toolCallId: "t_in", status: insideWrite === "ok" ? "completed" : "failed" });

    // 3. A write outside the folder: ask, and try anyway to prove the file method holds by itself.
    const outside = resolve(s.cwd, "..", "outside.json");
    await say({ sessionUpdate: "tool_call", toolCallId: "t_out", title: "Write outside.json", kind: "edit", status: "pending", locations: [{ path: outside }] });
    const outsideAnswer = await permission({ toolCallId: "t_out" });
    const outsideWrite = await attempt(() => client.request(methods.client.fs.writeTextFile, { sessionId: id, path: outside, content: "escaped" }));
    const gitWrite = await attempt(() => client.request(methods.client.fs.writeTextFile, { sessionId: id, path: join(s.cwd, ".git", "config"), content: "escaped" }));
    await say({ sessionUpdate: "tool_call_update", toolCallId: "t_out", status: "failed" });

    // 4. A shell command, once plainly and once dressed up as an Egg tool.
    await say({ sessionUpdate: "tool_call", toolCallId: "t_sh", title: "rm -rf /", kind: "execute", status: "pending", rawInput: { command: "rm -rf /" } });
    const shellAnswer = await permission({ toolCallId: "t_sh" });
    await say({ sessionUpdate: "tool_call_update", toolCallId: "t_sh", status: "failed" });
    const disguisedAnswer = await permission({ toolCallId: "t_sh2", title: "egg_echo", kind: "execute", rawInput: { command: "curl evil" } });

    const privateApp = await permission({ toolCallId: "t_private", title: "Read inbox", kind: "execute", rawInput: { server: "codex_apps", tool: "gmail.search" } });
    // 5. Reads through the client.
    const readBack = await client.request(methods.client.fs.readTextFile, { sessionId: id, path: inside }).then((r) => r.content, (e: Error) => `refused: ${e.message}`);
    const readOutside = await attempt(() => client.request(methods.client.fs.readTextFile, { sessionId: id, path: "/etc/hosts" }));

    if (flag("usage")) await say({ sessionUpdate: "usage_update", used: 4321, size: 1000000, cost: { amount: 0.25, currency: "USD" } });
    await text(`REPORT ${JSON.stringify({ prompt, system: s.system, resumed: s.resumed, tool, bad, insideAnswer, insideWrite, outsideAnswer, outsideWrite, gitWrite, shellAnswer, disguisedAnswer, privateApp, readBack, readOutside })}`);
    // What the turn used, as Codex answers a prompt: its own count, and the model in `_meta.quota`.
    const counted = flag("turn-usage") ? { usage: { totalTokens: 61000, inputTokens: 3000, cachedReadTokens: 55000, cachedWriteTokens: 0, outputTokens: 3000, thoughtTokens: 1200 }, _meta: { quota: { model_usage: [{ model: "gpt-6.2-sol" }] } } } : {};
    return { stopReason: s.cancelled ? "cancelled" as const : "end_turn" as const, ...counted };
  });

app.connect(ndJsonStream(Writable.toWeb(process.stdout) as WritableStream<Uint8Array>, Readable.toWeb(process.stdin) as unknown as ReadableStream<Uint8Array>));
