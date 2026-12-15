// Claude, driven through the Claude Agent SDK: the same Claude Code the user has, with a permission callback
// for every tool use, Egg's tools defined in this process, sessions with resume, and a given working folder.
import { CLAUDE } from "../programs/catalog.ts";
import { chosenFile } from "../programs/store.ts";
import { keyEnv } from "./by-key.ts";
import { claudeSignedOut } from "./claude-sign-in.ts";
import { type Limit, limitOf, limitOfEvent } from "./limits.ts";
import { createSdkMcpServer, query, tool, type CanUseTool, type Options, type SDKUserMessage } from "@anthropic-ai/claude-agent-sdk";
import type { RunEvent, SpendBilling } from "@egg/schema";
import { basename, resolve, sep } from "node:path";
import { type AgentDriver, type DriveOptions, type DriveResult, type DriveUsage, type EggTool, toolResponse } from "./driver.ts";
import { prepareSpawner } from "./sandbox.ts";
import { cardHint, fileHint, isCardTool, isWriteTool } from "./tool-hint.ts";
import { hostAllowed, mayFetch, maySearch, WEB_TOOLS } from "./web.ts";

const READ_TOOLS = ["Read", "Glob", "Grep"];
const WRITE_TOOLS = ["Write", "Edit", "MultiEdit"];

const inside = (cwd: string, path: unknown): boolean => {
  if (typeof path !== "string") return false;
  const full = resolve(cwd, path);
  return full === cwd || (full.startsWith(cwd + sep) && !full.slice(cwd.length).split(sep).includes(".git"));
};

async function* withImage(text: string, png: Buffer): AsyncGenerator<SDKUserMessage> {
  yield { type: "user", parent_tool_use_id: null, message: { role: "user", content: [
    { type: "text", text },
    { type: "image", source: { type: "base64", media_type: "image/png", data: png.toString("base64") } },
  ] } };
}

function label(name: string, input: Record<string, unknown>, tools: EggTool[]): string {
  const egg = tools.find((t) => `mcp__egg__${t.name}` === name);
  if (egg) return egg.label(input);
  const file = typeof input.file_path === "string" ? basename(input.file_path).replace(/\.(json|md)$/, "") : "";
  if (WRITE_TOOLS.includes(name)) return `writing ${file}`.trim();
  if (name === "Read") return `reading ${file}`.trim();
  if (name === "Skill") return "recalling how";
  return "looking around";
}

export class ClaudeDriver implements AgentDriver {
  readonly name = "claude";

  async available(): Promise<{ ok: boolean; detail: string }> {
    try { await import("@anthropic-ai/claude-agent-sdk"); }
    catch (e) { return { ok: false, detail: (e as Error).message }; }
    // Signed out, the brain is not offered as a stand-in, and the status says so.
    if (!keyEnv("claude").ANTHROPIC_API_KEY && await claudeSignedOut().catch(() => false)) return { ok: false, detail: "Claude Code is signed out" };
    return { ok: true, detail: "Claude Agent SDK" };
  }

  async drive(o: DriveOptions): Promise<DriveResult> {
    const abort = new AbortController();
    o.signal.addEventListener("abort", () => abort.abort(), { once: true });
    const server = createSdkMcpServer({
      name: "egg",
      version: "1",
      tools: o.tools.map((t) => tool(t.name, t.description, t.shape, (args) => toolResponse(t, args as Record<string, unknown>), { annotations: { readOnlyHint: !!t.readOnly, openWorldHint: false } })),
    });
    const eggTools = o.tools.map((t) => `mcp__egg__${t.name}`);
    // Structured file tools stay inside the worktree and skills. The owner has separately enabled unrestricted
    // Bash access, so shell commands run with the user's normal computer permissions.
    const readable = (path: unknown) => path === undefined || inside(o.cwd, path) || (!!o.savedFilesDir && inside(o.savedFilesDir, typeof path === "string" ? resolve(o.cwd, path) : path)) || (!!o.skills && inside(o.skills, path)) || (typeof path === "string" && o.readableFiles?.some((file) => resolve(file) === resolve(path)) === true);
    const canUseTool: CanUseTool = async (name, input) => {
      if (eggTools.includes(name) || name === "Skill") return { behavior: "allow", updatedInput: input };
      if (name === "Bash") return { behavior: "allow", updatedInput: input };
      if (READ_TOOLS.includes(name)) return readable(input.file_path ?? input.path) ? { behavior: "allow", updatedInput: input } : { behavior: "deny", message: "Use your working folder or the workspace’s saved files. Look up an earlier attachment with other_work." };
      if (WRITE_TOOLS.includes(name) && o.writes && inside(o.cwd, input.file_path)) return { behavior: "allow", updatedInput: input };
      if (name === "WebSearch" && maySearch(o.web)) return { behavior: "allow", updatedInput: input };
      if (name === "WebFetch" && hostAllowed(o.web, input.url)) return { behavior: "allow", updatedInput: input };
      if (name === "WebFetch" || name === "WebSearch") return { behavior: "deny", message: mayFetch(o.web) ? `Only these hosts: ${(o.web as string[]).join(", ")}.` : "You have no internet scope." };
      return { behavior: "deny", message: WRITE_TOOLS.includes(name) ? "You may only write definition files inside your working folder." : `${name} is not available. Use the Opal tools and file edits.` };
    };
    return this.attempt(o, server, eggTools, canUseTool, false, abort);
  }

  private async attempt(o: DriveOptions, server: ReturnType<typeof createSdkMcpServer>, eggTools: string[], canUseTool: CanUseTool, sandbox: boolean, abort: AbortController): Promise<DriveResult> {
    const emit = (e: RunEvent) => o.onEvent(e);
    const spawner = await prepareSpawner(o.cwd, o.network, sandbox, (note) => emit({ type: "status", status: "running", note }), o.web === true);
    const scopedCanUseTool: CanUseTool = async (name, input, context) => {
      if (name === "Bash") return { behavior: "allow", updatedInput: input };
      return canUseTool(name, input, context);
    };
    const keptClaude = chosenFile(CLAUDE);
    const options: Options = {
      cwd: o.cwd,
      ...(keyEnv("claude").ANTHROPIC_API_KEY ? { env: { ...process.env, ...keyEnv("claude") } } : {}),
      systemPrompt: o.brief,
      mcpServers: { egg: server }, strictMcpConfig: true,
      tools: [...READ_TOOLS, ...(o.writes ? WRITE_TOOLS : []), "Bash", "Skill", ...(mayFetch(o.web) ? ["WebFetch"] : []), ...(maySearch(o.web) ? ["WebSearch"] : [])],
      allowedTools: [],
      disallowedTools: ["NotebookEdit", "Task", "Agent", ...(mayFetch(o.web) ? [] : ["WebFetch"]), ...(maySearch(o.web) ? [] : ["WebSearch"])],
      permissionMode: "default",
      canUseTool: scopedCanUseTool,
      settingSources: [],
      includePartialMessages: true,
      abortController: abort,
      ...(o.model ? { model: o.model } : {}),
      ...(o.effort ? { effort: o.effort } : {}),
      ...(o.resume ? { resume: o.resume } : {}),
      ...(o.skills ? { plugins: [{ type: "local" as const, path: o.skills }], skills: "all" as const } : {}),
      ...(o.evolutionTrial ? { tools: [], strictMcpConfig: true, persistSession: false, maxTurns: 18,
        canUseTool: async (name, args) => eggTools.includes(name) ? { behavior: "allow" as const, updatedInput: args } : { behavior: "deny" as const, message: "Trial tools only" } } : {}),
      ...(o.textOnly && o.web !== true ? { tools: [], mcpServers: {}, strictMcpConfig: true, maxTurns: 1, persistSession: false, canUseTool: async () => ({ behavior: "deny" as const, message: "Text response only" }) } : {}),
      // Text with the web: searching and reading pages, nothing of this computer.
      ...(o.textOnly && o.web === true ? { tools: [...WEB_TOOLS], mcpServers: {}, strictMcpConfig: true, maxTurns: 12, persistSession: false,
        canUseTool: async (name: string, args: Record<string, unknown>) => WEB_TOOLS.includes(name) ? { behavior: "allow" as const, updatedInput: args } : { behavior: "deny" as const, message: "Only the web" } } : {}),
      spawnClaudeCodeProcess: (s) => spawner.spawn(s as never) as never,
      // The newest Claude Code Opal keeps (programs/store.ts), never older than the SDK's own, so servers go in the first request.
      ...(keptClaude ? { pathToClaudeCodeExecutable: keptClaude } : {}),
      mcpServersDelivery: "initialize",
    };

    let text = "";
    // The last words the agent wrote. The result holds only its final message, which is empty when the turn ends
    // on a tool call: then what it said before that, which the owner already saw stream in, is its answer.
    let said = "";
    let tokens = 0;
    let session: string | null = null;
    let error: string | undefined;
    let overBudget = false;
    // What each model used, as the agent totals it at the end. Until then, and for a run cut short, the count is
    // kept from each reply: one figure per message, since a message arrives once per block with the same usage.
    let billed: SpendBilling = "plan";
    let limit: Limit | null = null;
    let totals: DriveUsage[] | null = null;
    const replies = new Map<string, DriveUsage>();
    const writing = new Map<number, { id: string; name: string; json: string; sent: string; at: number; chars?: number }>();
    try {
      for await (const m of query({ prompt: o.image ? withImage(o.prompt, o.image) : o.prompt, options })) {
        if (m.type === "system" && m.subtype === "init") { session = m.session_id; emit({ type: "session", id: m.session_id }); billed = !m.apiKeySource || m.apiKeySource === "none" || m.apiKeySource === "oauth" ? "plan" : "key"; }
        else if (m.type === "system" && m.subtype === "compact_boundary") emit({ type: "compacted" });
        // Claude says when a window of the plan is used up, before the error that follows it.
        else if (m.type === "rate_limit_event") limit = limitOfEvent(m.rate_limit_info) ?? limit;
        else if (m.type === "stream_event") {
          const ev = m.event as { type: string; index?: number; delta?: { type: string; text?: string; thinking?: string; partial_json?: string }; content_block?: { type: string; id?: string; name?: string } };
          // A tool call is announced as soon as the agent starts writing it, and again as a card's first facts appear.
          if (ev.type === "message_start") writing.clear();
          if (ev.type === "content_block_start" && ev.content_block?.type === "tool_use" && ev.content_block.id && ev.content_block.name) {
            writing.set(ev.index ?? 0, { id: ev.content_block.id, name: ev.content_block.name, json: "", sent: "", at: 0 });
            emit({ type: "tool_start", id: ev.content_block.id, name: ev.content_block.name });
          }
          if (ev.type === "content_block_delta" && ev.delta?.type === "input_json_delta") {
            const call = writing.get(ev.index ?? 0);
            if (call && isCardTool(call.name)) {
              call.json += ev.delta.partial_json ?? "";
              const hint = cardHint(call.json);
              const now = JSON.stringify(hint);
              if (now !== "{}" && now !== call.sent) { call.sent = now; emit({ type: "tool_start", id: call.id, name: call.name, hint }); }
            }
            if (call && (call.name === "world" || call.name.endsWith("__world"))) {
              const piece = ev.delta.partial_json ?? "";
              call.chars = (call.chars ?? 0) + piece.length;
              if (call.json.length < 2048) call.json += piece.slice(0, 2048 - call.json.length);
              if (Date.now() - call.at >= 250 && /"action"\s*:\s*"write"/.test(call.json)) {
                const progress = `Preparing scene · ${call.chars.toLocaleString("en-US")} characters`;
                call.at = Date.now();
                emit({ type: "tool_start", id: call.id, name: call.name, hint: { progress } });
              }
            }
            // A page, collection or view being written is told of as it grows, a few times a second at most.
            if (call && isWriteTool(call.name)) {
              call.json += ev.delta.partial_json ?? "";
              if (Date.now() - call.at >= 250) {
                const hint = fileHint(call.json, call.name);
                const now = hint ? JSON.stringify(hint) : "";
                if (hint && now !== call.sent) { call.sent = now; call.at = Date.now(); emit({ type: "tool_start", id: call.id, name: call.name, hint }); }
              }
            }
          }
          if (ev.type === "content_block_delta" && ev.delta?.type === "text_delta" && ev.delta.text) emit({ type: "text_delta", text: ev.delta.text });
          if (ev.type === "content_block_delta" && ev.delta?.type === "thinking_delta" && ev.delta.thinking) emit({ type: "thinking_delta", text: ev.delta.thinking });
        } else if (m.type === "assistant") {
          const usage = m.message.usage as { input_tokens?: number; output_tokens?: number } | undefined;
          tokens += (usage?.output_tokens ?? 0) + (usage?.input_tokens ?? 0);
          const u = m.message.usage as { input_tokens?: number; output_tokens?: number; cache_read_input_tokens?: number | null; cache_creation_input_tokens?: number | null } | undefined;
          if (u) replies.set(m.message.id, { model: m.message.model, input: u.input_tokens ?? 0, output: u.output_tokens ?? 0, cacheRead: u.cache_read_input_tokens ?? 0, cacheWrite: u.cache_creation_input_tokens ?? 0, billed });
          for (const block of m.message.content) {
            if (block.type === "text" && block.text.trim()) said = block.text;
            if (block.type === "tool_use") emit({ type: "tool_use", id: block.id, name: block.name, input: block.input, label: label(block.name, block.input as Record<string, unknown>, o.tools) });
          }
          emit({ type: "usage", tokens });
          if (tokens > o.maxTokens) { overBudget = true; abort.abort(); break; }
        } else if (m.type === "user" && Array.isArray(m.message.content)) {
          for (const block of m.message.content) {
            if (typeof block === "object" && block.type === "tool_result") emit({ type: "tool_result", id: block.tool_use_id, ok: !block.is_error });
          }
        } else if (m.type === "result") {
          session = m.session_id;
          if (m.subtype === "success" && (m as { is_error?: boolean }).is_error) error = m.result;
          else if (m.subtype === "success") text = m.result.trim() ? m.result : said;
          else error = m.errors?.join("; ") || m.subtype;
          emit({ type: "usage", tokens, costUsd: m.total_cost_usd });
          // A running total for the session: a resumed one starts from what its earlier turns used.
          totals = Object.entries(m.modelUsage ?? {}).map(([model, u]) => ({ model, input: u.inputTokens, output: u.outputTokens, cacheRead: u.cacheReadInputTokens, cacheWrite: u.cacheCreationInputTokens, usd: u.costUSD, billed }));
        }
      }
    } catch (e) {
      if (!abort.signal.aborted) error = (e as Error).message;
    } finally {
      spawner.release();
    }
    if (error) limit = limitOf(error, o.model) ?? limit;
    return { ok: !error && !overBudget && !o.signal.aborted, text, tokens, session, error, overBudget, ...(error && limit ? { limit } : {}), usage: totals?.length ? totals : [...replies.values()].map((u) => ({ ...u, billed })), sessionTotals: !!totals?.length };
  }
}
