// Every agent that is not Claude, driven through the Agent Client Protocol, version 1: Egg starts the agent's
// own command, speaks ACP over its stdio, hands it the Egg tool server, answers its permission requests and
// file requests by Egg's rules, and turns its updates into Egg's one event vocabulary.
import { limitOf, saysLimit } from "./limits.ts";
import {
  methods, PROTOCOL_VERSION, RequestError,
  type ContentBlock, type McpServer, type NewSessionRequest, type RequestPermissionRequest, type RequestPermissionResponse, type SessionConfigOption, type SessionUpdate, type ToolCallUpdate, type ToolKind,
} from "@agentclientprotocol/sdk";
import { randomUUID } from "node:crypto";
import type { RunEvent } from "@egg/schema";
import { type ChildProcess, spawn } from "node:child_process";
import { accessSync, constants, lstatSync, mkdirSync, readFileSync, realpathSync, statSync, writeFileSync } from "node:fs";
import { basename, delimiter, dirname, join, resolve, sep } from "node:path";
import { AcpProcess, IdleAdapter, type TurnHandlers } from "./acp-process.ts";
import { fileURLToPath } from "node:url";
import { hostAllowed, maySearch } from "./web.ts";
import type { AgentDriver, DriveOptions, DriveResult, EggTool } from "./driver.ts";
import { startToolServer, TOOL_SERVER } from "./mcp-server.ts";
import { draftsOf } from "./acp-drafts.ts";
import { currentModel, modelOf, turnUsageOf, type TurnUsage } from "./acp-usage.ts";
import { cardHint, fileHint, isCardTool } from "./tool-hint.ts";

const BRIDGE = fileURLToPath(new URL("./mcp-stdio-bridge.ts", import.meta.url));
/** Kinds of tool call that change something. Only a call to Egg's own named MCP server may pass as execute. */
const ACTING: ToolKind[] = ["edit", "delete", "move", "execute", "fetch", "switch_mode"];
const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/** Splits a command line into words, honouring quotes. No shell is involved. */
export const words = (command: string): string[] => [...command.matchAll(/"([^"]*)"|'([^']*)'|(\S+)/g)].map((m) => m[1] ?? m[2] ?? m[3]!);

function onPath(command: string): string | null {
  const places = command.includes(sep) ? [resolve(command)] : (process.env.PATH ?? "").split(delimiter).filter(Boolean).map((d) => join(d, command));
  for (const place of places) {
    try { accessSync(place, constants.X_OK); if (statSync(place).isFile()) return place; } catch { /* next */ }
  }
  return null;
}

/** The path with links followed, even when its last parts do not exist yet. Null for a link that leads nowhere. */
function real(path: string): string | null {
  const tail: string[] = [];
  for (let head = path; ; ) {
    try { return join(realpathSync(head), ...tail); }
    catch {
      if (lstatSync(head, { throwIfNoEntry: false })) return null;
      const up = dirname(head);
      if (up === head) return path;
      tail.unshift(basename(head));
      head = up;
    }
  }
}

/** What follows `root` in `path`, or null when the path is not inside it. A link cannot lead out. */
function under(root: string, path: string): string | null {
  const r = real(root);
  const p = real(resolve(root, path));
  if (!r || !p) return null;
  return p === r ? "" : p.startsWith(r + sep) ? p.slice(r.length) : null;
}

type Scope = Pick<DriveOptions, "cwd" | "skills" | "writes" | "tools" | "web" | "readableFiles" | "savedFilesDir" | "evolutionTrial" | "textOnly">;
const readable = (o: Scope, path: string): boolean => [o.cwd, o.skills, o.savedFilesDir].some((root) => !!root && under(root, resolve(o.cwd, path)) !== null) || !!o.readableFiles?.some((file) => resolve(file) === resolve(path));
const writable = (o: Scope, path: string): boolean => {
  const rest = o.writes ? under(o.cwd, path) : null;
  return rest !== null && !rest.split(sep).includes(".git");
};

type Call = { name?: string | null; title?: string | null; kind?: ToolKind | null; input?: unknown; paths: string[]; said: boolean; done: boolean };

/** Agents name a tool from a tool server each in their own way: `egg_query`, `mcp__egg__query`, `query (egg MCP Server)`. */
function eggTool(tools: EggTool[], call: Call): EggTool | undefined {
  const input = call.input && typeof call.input === "object" ? call.input as Record<string, unknown> : null;
  const codexMcp = call.kind === "execute" && input?.server === TOOL_SERVER && typeof input.tool === "string";
  if (ACTING.includes(call.kind ?? "other") && !codexMcp) return undefined;
  if (call.kind === "execute" && input?.server === TOOL_SERVER && typeof input.tool === "string") return tools.find((t) => t.name === input.tool);
  for (const text of call.name ? [call.name] : [call.title]) {
    const s = (text ?? "").trim().toLowerCase();
    const hit = tools.find((t) => new RegExp(`^(mcp[^a-z0-9\\s]+)?${TOOL_SERVER}[^a-z0-9\\s]+${t.name}$`).test(s) || new RegExp(`^${t.name}\\s*\\(${TOOL_SERVER}\\b[^)]*\\)$`).test(s) || s === t.name);
    if (hit) return hit;
  }
  return undefined;
}

/** An Egg tool's arguments, whether the agent reports them bare or as `{server, tool, arguments}`. */
function eggArgs(raw: unknown): Record<string, unknown> {
  const input = raw && typeof raw === "object" ? raw as Record<string, unknown> : {};
  return input.server === TOOL_SERVER && input.arguments && typeof input.arguments === "object" ? input.arguments as Record<string, unknown> : input;
}

function label(call: Call, egg: EggTool | undefined): string {
  if (egg) {
    try { return egg.label(eggArgs(call.input)); } catch { return "working"; }
  }
  const file = call.paths[0] ? basename(call.paths[0]).replace(/\.(json|md)$/, "") : "";
  if (call.kind === "edit") return `writing ${file}`.trim();
  if (call.kind === "read") return `reading ${file}`.trim();
  return "looking around";
}

/** Structured ACP file access stays scoped. The owner-authorized terminal is the deliberate local-computer exception. */
const urlOf = (input: unknown): string | undefined => {
  if (!input || typeof input !== "object") return undefined;
  const i = input as Record<string, unknown>;
  const u = i.url ?? i.uri ?? i.href;
  return typeof u === "string" ? u : undefined;
};

function allowed(o: Scope, call: Call): boolean {
  const kind = call.kind ?? "other";
  if (o.textOnly) return kind === "fetch" && o.web === true;
  if (eggTool(o.tools, call)) return true;
  if (o.evolutionTrial) return false;
  // Only Opal's MCP server may supply app actions. Preserve ordinary terminal commands.
  const raw = call.input as { server?: unknown; tool?: unknown } | null;
  if ((raw?.server && raw.tool) || /^mcp[._:]/i.test(call.name ?? call.title ?? "")) return false;
  if (kind === "think") return true;
  // The owner has enabled ACP terminals with their normal local account permissions.
  if (kind === "execute") return true;
  // There is no sandbox to keep private folders unreadable here, so a read that names a place must name one inside.
  if (kind === "read" || kind === "search") return call.paths.every((p) => readable(o, p));
  if (kind === "edit") return call.paths.length > 0 && call.paths.every((p) => writable(o, p));
  // Reading the web, within the hatchling's internet scope: a fetch must name a host it may reach.
  if (kind === "fetch") return hostAllowed(o.web, urlOf(call.input)) || (maySearch(o.web) && !urlOf(call.input));
  return false;
}

const outputSize = (u: ToolCallUpdate): number =>
  (u.content ?? []).reduce((n, c) => n + (c.type === "content" && c.content.type === "text" ? c.content.text.length : c.type === "diff" ? c.newText.length : 0), 0) || JSON.stringify(u.rawOutput ?? "").length;

/** What one agent needs beyond plain ACP: its environment for a run, and lines added to the brief. */
export type AcpProfile = {
  env?: (o: DriveOptions) => Record<string, string>; notes?: (o: DriveOptions) => string;
  /** Why the agent cannot run now (signed out), or null when it can or cannot be told. */
  ready?: () => Promise<string | null>;
};

export class AcpDriver implements AgentDriver {
  readonly name: string;
  private readonly command: string;
  private readonly profile: AcpProfile;
  private readonly idle = new IdleAdapter();

  close(): Promise<void> { return this.idle.close(); }

  constructor(command?: string, name = "acp", profile: AcpProfile = {}) { this.command = command ?? ""; this.name = name; this.profile = profile; }

  /** The agent's name for messages: a named profile, else its command. */
  private who(command: string): string { return this.name === "acp" ? basename(command) : this.name; }

  async available(): Promise<{ ok: boolean; detail: string }> {
    const [command] = words(this.command);
    if (!command) return { ok: false, detail: "No agent command is set" };
    if (!onPath(command)) return { ok: false, detail: `${this.who(command)} is not installed` };
    const why = await this.profile.ready?.().catch(() => null);
    return why ? { ok: false, detail: why } : { ok: true, detail: `${this.who(command)} over ACP` };
  }

  drive(o: DriveOptions): Promise<DriveResult> { return this.driveTurn(o, true); }

  private async driveTurn(o: DriveOptions, takeIdle: boolean): Promise<DriveResult> {
    const [command, ...args] = words(this.command);
    if (!command) return { ok: false, text: "", tokens: 0, error: "No agent command is set." };
    const who = this.who(command);
    const brief = [o.brief, this.profile.notes?.(o)].filter(Boolean).join("\n\n");
    const emit = (e: RunEvent) => o.onEvent(e);
    const stop = new AbortController();
    let session: string | null = null;
    let current = "";
    let earlier = "";
    let chars = 0;
    let reported = 0;
    let tokens = 0;
    let costUsd: number | undefined;
    let told = "";
    let error: string | undefined;
    let overBudget = false;
    let live = false;
    let canPark = false;
    let cancel = () => {};

    const halt = () => { if (!stop.signal.aborted) { stop.abort(); cancel(); } };
    /** Counts what the agent reports. Where it reports nothing, text length stands in, so a runaway is still stopped. */
    const count = (say: boolean) => {
      tokens = Math.max(reported, Math.ceil(chars / 4));
      if (say && told !== `${tokens} ${costUsd}`) {
        told = `${tokens} ${costUsd}`;
        emit({ type: "usage", tokens, ...(costUsd !== undefined ? { costUsd } : {}) });
      }
      if (tokens > o.maxTokens && !overBudget) { overBudget = true; halt(); }
    };

    const calls = new Map<string, Call>();
    const track = (u: ToolCallUpdate): Call => {
      const c = calls.get(u.toolCallId) ?? { paths: [], said: false, done: false };
      calls.set(u.toolCallId, c);
      if (u.name != null) c.name = u.name;
      if (u.title != null) c.title = u.title;
      if (u.kind != null) c.kind = u.kind;
      if (u.rawInput !== undefined) c.input = u.rawInput;
      const paths = [...(u.locations ?? []).map((l) => l.path), ...(u.content ?? []).flatMap((x) => (x.type === "diff" ? [x.path] : []))];
      if (paths.length) c.paths = [...new Set([...c.paths, ...paths])];
      const egg = eggTool(o.tools, c);
      const over = u.status === "completed" || u.status === "failed";
      // An Egg tool's line is written from its arguments, so wait for them when they come a moment later.
      if (!c.said && (!egg || c.input !== undefined || over || u.status === "in_progress")) {
        c.said = true;
        if (current.trim()) earlier = current;
        current = "";
        chars += JSON.stringify(c.input ?? "").length;
        // A card's tool call arrives whole: its placeholder is told of just before it.
        if (egg && isCardTool(egg.name)) {
          const hint = cardHint(JSON.stringify(eggArgs(c.input)));
          if (Object.keys(hint).length) emit({ type: "tool_start", id: u.toolCallId, name: `mcp__${TOOL_SERVER}__${egg.name}`, hint });
        }
        // An Egg tool's input is its arguments alone, as Claude gives them: the page reads its target from them.
        emit({ type: "tool_use", id: u.toolCallId, name: egg ? `mcp__${TOOL_SERVER}__${egg.name}` : (c.name ?? c.title ?? "tool"), input: egg ? eggArgs(c.input) : c.input ?? {}, label: label(c, egg) });
      }
      if (over && !c.done) {
        c.done = true;
        chars += outputSize(u);
        emit({ type: "tool_result", id: u.toolCallId, ok: u.status === "completed" });
        count(true);
      }
      return c;
    };

    // Edits the agent makes itself, told of as Claude's file tools are, once per file per call.
    const drafted = new Set<string>();
    const drafts = (u: ToolCallUpdate) => {
      for (const d of draftsOf(u, (p) => under(o.cwd, p))) {
        const id = `${u.toolCallId}:${d.path}`;
        if (drafted.has(id)) continue;
        drafted.add(id);
        const hint = d.name === "Write" ? fileHint(JSON.stringify(d.input), "Write") : null;
        if (hint?.text) emit({ type: "tool_start", id, name: d.name, hint });
        emit({ type: "tool_use", id, name: d.name, input: d.input, label: `writing ${basename(d.path).replace(/\.json$/, "")}` });
      }
    };

    const update = (u: SessionUpdate) => {
      if (u.sessionUpdate === "agent_message_chunk" && u.content.type === "text" && u.content.text) {
        current += u.content.text;
        chars += u.content.text.length;
        emit({ type: "text_delta", text: u.content.text });
      } else if (u.sessionUpdate === "agent_thought_chunk" && u.content.type === "text" && u.content.text) {
        chars += u.content.text.length;
        emit({ type: "thinking_delta", text: u.content.text });
      } else if (u.sessionUpdate === "tool_call" || u.sessionUpdate === "tool_call_update") {
        track(u);
        drafts(u);
      } else if (u.sessionUpdate === "usage_update") {
        reported = Math.max(reported, u.used);
        if (u.cost?.currency === "USD") costUsd = u.cost.amount;
        return count(true);
      }
      count(false);
    };

    const permit = (p: RequestPermissionRequest): RequestPermissionResponse => {
      const yes = !stop.signal.aborted && p.sessionId === session && allowed(o, track(p.toolCall));
      // Always for this one call only, so every later call is asked about again.
      const option = (yes ? ["allow_once", "allow_always"] : ["reject_once", "reject_always"]).map((k) => p.options.find((x) => x.kind === k)).find(Boolean);
      return { outcome: option ? { outcome: "selected", optionId: option.optionId } : { outcome: "cancelled" } };
    };

    const handlers: TurnHandlers = {
      accepts: id => !reuse || (live && id === session && !stop.signal.aborted),
      update: params => { if (live && params.sessionId === session) update(params.update); },
      [methods.client.session.requestPermission]: ({ params }) => permit(params),
      [methods.client.fs.readTextFile]: ({ params }) => {
        if (o.evolutionTrial || o.textOnly || !readable(o, params.path)) throw new RequestError(-32602, "Use your working folder or the workspace’s saved files. Look up an earlier attachment with other_work.");
        let content: string;
        try { content = readFileSync(resolve(o.cwd, params.path), "utf8"); } catch { throw RequestError.resourceNotFound(params.path); }
        if (params.line != null || params.limit != null) {
          const from = Math.max(0, (params.line ?? 1) - 1);
          content = content.split("\n").slice(from, params.limit != null ? from + params.limit : undefined).join("\n");
        }
        chars += content.length;
        count(false);
        return { content };
      },
      [methods.client.fs.writeTextFile]: ({ params }) => {
        if (o.textOnly || !writable(o, params.path)) throw new RequestError(-32602, "You may only write definition files inside your working folder.");
        const full = resolve(o.cwd, params.path);
        mkdirSync(dirname(full), { recursive: true });
        writeFileSync(full, params.content);
        // ACP agents write through the client's filesystem request rather than a named Write tool. Turn that
        // request into the same draft events as Claude so the mini window can show a new screen as it lands.
        const path = under(o.cwd, params.path);
        const hint = path ? fileHint(JSON.stringify({ file_path: path, content: params.content }), "Write") : null;
        if (path && hint?.text) {
          const id = `acp-write:${Date.now()}:${path}`;
          emit({ type: "tool_start", id, name: "Write", hint });
          emit({ type: "tool_use", id, name: "Write", input: { file_path: path, content: params.content }, label: `writing ${basename(path).replace(/\.json$/, "")}` });
        }
        return {};
      },
      [methods.client.terminal.create]: async ({ params }) => {
        if (o.evolutionTrial || o.textOnly || params.sessionId !== session) throw new RequestError(-32602, "Terminal unavailable.");
        const cwd = resolve(params.cwd ?? o.cwd);
        const env = { ...process.env, ...Object.fromEntries((params.env ?? []).map((v) => [v.name, v.value])) };
        const child = spawn(params.command, params.args ?? [], { cwd, env, stdio: ["pipe", "pipe", "pipe"], detached: true });
        const limit = Math.max(4096, Math.min(params.outputByteLimit ?? 1_000_000, 1_000_000));
        const id = randomUUID();
        const terminal = { child, output: "", limit, truncated: false, done: Promise.resolve({ exitCode: null as number | null, signal: null as NodeJS.Signals | null }), status: undefined as { exitCode: number | null; signal: NodeJS.Signals | null } | undefined };
        const add = (chunk: Buffer | string) => {
          terminal.output += chunk.toString();
          if (Buffer.byteLength(terminal.output) > limit) { terminal.output = terminal.output.slice(-limit); terminal.truncated = true; }
        };
        child.stdout?.on("data", add);
        child.stderr?.on("data", add);
        terminal.done = new Promise((done) => {
          child.once("exit", (exitCode, signal) => { terminal.status = { exitCode, signal }; done(terminal.status); });
          child.once("error", (error) => { add(error.message); terminal.status = { exitCode: 1, signal: null }; done(terminal.status); });
        });
        terminals.set(id, terminal);
        const shownCommand = [params.command, ...(params.args ?? [])].join(" ").slice(0, 120);
        emit({ type: "tool_use", id, name: "execute", input: { command: params.command, args: params.args ?? [] }, label: `running ${shownCommand}` });
        void terminal.done.then((status) => emit({ type: "tool_result", id, ok: status.exitCode === 0 })).catch(() => undefined);
        return { terminalId: id };
      },
      [methods.client.terminal.output]: ({ params }) => {
        const t = findTerminal(params.sessionId, params.terminalId);
        return { output: t.output, truncated: t.truncated, ...(t.status ? { exitStatus: t.status } : {}) };
      },
      [methods.client.terminal.waitForExit]: async ({ params }) => {
        const t = findTerminal(params.sessionId, params.terminalId);
        return t.status ?? await t.done;
      },
      [methods.client.terminal.kill]: ({ params }) => {
        const t = findTerminal(params.sessionId, params.terminalId);
        if (t.status === undefined) { try { if (t.child.pid) process.kill(-t.child.pid, "SIGTERM"); } catch { /* already gone */ } }
        return {};
      },
      [methods.client.terminal.release]: ({ params }) => {
        const t = findTerminal(params.sessionId, params.terminalId);
        if (t.status === undefined) { try { if (t.child.pid) process.kill(-t.child.pid, "SIGTERM"); } catch { /* already gone */ } }
        terminals.delete(params.terminalId);
        return {};
      },
    };

    const server = await startToolServer(o.tools);
    const terminals = new Map<string, { child: ChildProcess; output: string; limit: number; truncated: boolean; done: Promise<{ exitCode: number | null; signal: NodeJS.Signals | null }>; status?: { exitCode: number | null; signal: NodeJS.Signals | null } }>();
    const stopTerminals = () => {
      for (const t of terminals.values()) if (t.status === undefined) { try { if (t.child.pid) process.kill(-t.child.pid, "SIGTERM"); } catch { /* already gone */ } }
      terminals.clear();
    };
    const findTerminal = (sessionId: string, terminalId: string) => {
      if (sessionId !== session) throw new RequestError(-32602, "Unknown session.");
      const t = terminals.get(terminalId);
      if (!t) throw new RequestError(-32602, "Unknown terminal.");
      return t;
    };
    const env = this.profile.env?.(o) ?? {};
    const reuse = this.name === "codex" && o.keepWarm;
    const key = JSON.stringify([o.cwd, o.writes, env]);
    const cached = reuse && takeIdle ? this.idle.take(key) : undefined;
    let adapter: AcpProcess;
    try { adapter = cached ?? new AcpProcess(command, args, o.cwd, { ...process.env, ...env }, o.writes, who); }
    catch (e) { await server.close(); return { ok: false, text: "", tokens: 0, error: `${who} could not start (${(e as Error).message})` }; }
    adapter.handlers = handlers;
    const { gone, connection } = adapter;
    const exited = gone.catch(() => {});
    const halted = new Promise<never>((_, reject) => stop.signal.addEventListener("abort", () => reject(new Error("stopped")), { once: true }));
    halted.catch(() => {});
    if (o.signal.aborted) halt();
    o.signal.addEventListener("abort", halt, { once: true });
    const agent = connection.agent;
    // A closed connection does not say why it closed. The exit that follows does, so wait a moment for it.
    const ask = <T>(request: Promise<T>): Promise<T> => Promise.race([
      request.catch(async (e) => { if (connection.signal.aborted) await Promise.race([gone, sleep(500)]); throw e; }),
      gone,
      halted,
    ]);
    let submitted = false;
    let turn: Promise<unknown> = Promise.resolve();
    // What the turn used, as the agent counts it when the prompt ends, and the model it ran on.
    let used: TurnUsage | null = null;
    let ranOn: string | null = o.model ?? null;

    try {
      const hello = await ask(adapter.hello);
      if (hello.protocolVersion !== PROTOCOL_VERSION) throw new Error(`${who} speaks ACP version ${hello.protocolVersion}. Opal speaks version ${PROTOCOL_VERSION}.`);
      const can = hello.agentCapabilities ?? {};
      canPark = !!(reuse && can.sessionCapabilities?.close && (can.sessionCapabilities.resume || can.loadSession));
      // Every agent takes a tool server it starts itself. Only some take one that is already running.
      const tools: McpServer = can.mcpCapabilities?.http
        ? { type: "http", name: TOOL_SERVER, url: server.url, headers: [] }
        : { name: TOOL_SERVER, command: process.execPath, args: [BRIDGE], env: [{ name: "EGG_MCP_URL", value: server.url }] };
      // The brief goes in the session's system prompt where the agent offers one, else first in the first prompt.
      const slot = !!can.sessionCapabilities?.systemPrompt;
      const setup: NewSessionRequest = {
        cwd: o.cwd,
        mcpServers: [tools],
        ...(slot ? { systemPrompt: { mode: "append", content: [{ type: "text", text: brief }] } } : {}),
        ...(o.skills && can.sessionCapabilities?.additionalDirectories ? { additionalDirectories: [o.skills] } : {}),
      };

      let resumed = false;
      let offered: SessionConfigOption[] = [];
      if (o.resume && (can.sessionCapabilities?.resume || can.loadSession)) {
        try {
          // Loading replays the old conversation as updates. They are not this turn's events, so `live` is still off.
          // A session picked up again offers its settings too, and the effort is set again each turn.
          const back = can.sessionCapabilities?.resume
            ? await ask(agent.request(methods.agent.session.resume, { ...setup, sessionId: o.resume }))
            : await ask(agent.request(methods.agent.session.load, { ...setup, sessionId: o.resume }));
          offered = (back as { configOptions?: SessionConfigOption[] | null } | null)?.configOptions ?? [];
          session = o.resume;
          resumed = true;
        } catch (e) {
          // A session that can no longer be resumed must not stop the conversation.
          if (!adapter.alive || stop.signal.aborted) throw e;
        }
      }
      if (!resumed) {
        const made = await ask(agent.request(methods.agent.session.new, setup));
        session = made.sessionId;
        offered = made.configOptions ?? [];
      }
      const id = session!;
      emit({ type: "session", id });
      cancel = () => { void agent.notify(methods.agent.session.cancel, { sessionId: id }).catch(() => {}); };

      // The model asked for, or else the newest the agent offers of its family (luna, terra, sol, astra), as Codex may name it otherwise.
      const models = offered.find((c) => c.category === "model" && c.type === "select");
      const values = models?.type === "select" ? models.options.flatMap((x) => ("value" in x ? [String(x.value)] : [])) : [];
      const family = o.model ? /(luna|terra|sol|astra)/.exec(o.model)?.[1] : undefined;
      const value = !o.model ? undefined : values.includes(o.model) ? o.model : family ? values.filter((v) => new RegExp(`\\b${family}\\b`).test(v)).sort().at(-1) : undefined;
      if (models && value) await ask(agent.request(methods.agent.session.setConfigOption, { sessionId: id, configId: models.id, value })).catch((e) => { if (!adapter.alive || stop.signal.aborted) throw e; });

      // A quick job asks for the least thinking the agent offers; a build for a middle amount, never the owner's highest.
      const thought = o.effort ? offered.find((c) => c.category === "thought_level" && c.type === "select") : undefined;
      const wanted = o.effort === "low" ? ["none", "minimal", "low"] : o.effort === "high" ? ["max", "xhigh", "high", "medium"] : ["medium", "low"];
      const least = thought?.type === "select" ? wanted.find((v) => thought.options.some((x) => "value" in x && x.value === v)) : undefined;
      if (thought && least) await ask(agent.request(methods.agent.session.setConfigOption, { sessionId: id, configId: thought.id, value: least })).catch((e) => { if (!adapter.alive || stop.signal.aborted) throw e; });

      const prompt = resumed || slot ? o.prompt : `${brief}\n\n${o.prompt}`;
      chars += prompt.length + (slot && !resumed ? brief.length : 0);
      live = true;
      submitted = true;
      const content: ContentBlock[] = [{ type: "text", text: prompt }];
      if (o.image) {
        if (can.promptCapabilities?.image) content.push({ type: "image", mimeType: "image/png", data: o.image.toString("base64") });
        else if (o.imageFallback) content.push({ type: "text", text: o.imageFallback });
        else throw new Error("This agent cannot inspect images");
      }
      const asked = agent.request(methods.agent.session.prompt, { sessionId: id, prompt: content });
      turn = asked;
      const end = await ask(asked);
      used = turnUsageOf(end);
      ranOn = modelOf(end) ?? ranOn ?? currentModel(offered);
      if (end.stopReason !== "end_turn" && !stop.signal.aborted) error = `${who} stopped: ${end.stopReason.replace(/_/g, " ")}`;
    } catch (e) {
      if (!stop.signal.aborted) error = e instanceof RequestError && e.code === -32000 ? `Sign in to ${who} first, then try again.` : (e as Error).message;
    } finally {
      live = false;
      cancel = () => {};
      o.signal.removeEventListener("abort", halt);
      adapter.handlers = undefined;
      stopTerminals();
      await server.close();
      let parked = false;
      if (canPark && session && !error && !stop.signal.aborted && !o.signal.aborted) {
        // Unload the run before reusing the adapter: each run gets fresh tool credentials and handlers.
        const unloaded = await agent.request(methods.agent.session.close, { sessionId: session }, { cancellationSignal: AbortSignal.timeout(1500), stopWaitingOnCancel: true }).then(() => true, () => false);
        if (unloaded && !o.signal.aborted) parked = this.idle.put(key, adapter);
      }
      if (!parked) {
        if (stop.signal.aborted) await Promise.race([turn.catch(() => {}), exited, sleep(250)]);
        await adapter.close(!stop.signal.aborted);
      }
    }
    // An idle process can die between checkout and session setup. Retry only before sending the prompt.
    if (cached && error && !submitted && !stop.signal.aborted && !o.signal.aborted) return this.driveTurn(o, false);
    count(true);
    // ACP gives one count, the size of the context, and sometimes a cost. Which account pays is the agent's own business:
    // it is taken as a subscription, so the figure reads as what the API would ask.
    // A turn cut short has no count of its own: then the size of its context stands in, which is rough.
    // A turn's own count is priced from the model: an agent's cost is the session's so far, not the turn's.
    const usage = used
      ? [{ model: ranOn, ...used, usd: null, billed: "plan" as const }]
      : [{ model: ranOn, input: tokens, output: 0, cacheRead: 0, cacheWrite: 0, usd: costUsd ?? null, billed: "plan" as const }];
    // A limit is known from the agent's words: Codex says its usage limit is reached, and when to try again.
    // Codex can say it as its reply and fail with "Internal error": then its reply is the reason.
    const on = ranOn ?? o.model ?? (this.name === "codex" ? "gpt" : null);
    if (error && !limitOf(error, on) && saysLimit(current)) error = current.trim().slice(-300);
    const limit = error ? limitOf(error, on) : null;
    return { ok: !error && !overBudget && !o.signal.aborted, text: current.trim() ? current : earlier, tokens, session, error, overBudget, usage, ...(limit ? { limit } : {}) };
  }
}
