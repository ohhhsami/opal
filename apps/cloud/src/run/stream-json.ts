// Reads an agent's line-by-line JSON output into activity entries and the final result. Each agent has its own
// shape of event; what comes out is the same for all of them.
import type { ActivityEntry } from "@egg/schema";

export type Seen = { kind: ActivityEntry["kind"]; text: string };
export type Result = { ok: boolean; text: string };
export type Parsed = { entries: Seen[]; result: Result | null };

type Block = { type?: string; text?: string; name?: string; input?: Record<string, unknown> };
type Line = { type?: string; subtype?: string; is_error?: boolean; result?: string; message?: { content?: Block[] } };

/** The log is read in byte ranges. Only whole lines are taken; a half-written last line waits for the next read. */
export function wholeLines(bytes: Uint8Array): { text: string; used: number } {
  const used = bytes.lastIndexOf(10) + 1;
  return { text: new TextDecoder().decode(bytes.subarray(0, used)), used };
}

export function parseStream(text: string, agent: "claude" | "codex" = "claude", previousMessage = ""): Parsed {
  if (agent === "codex") return parseCodex(text, previousMessage);
  const entries: Seen[] = [];
  let result: Result | null = null;
  for (const raw of text.split("\n")) {
    if (!raw.trim()) continue;
    let line: Line;
    try {
      line = JSON.parse(raw) as Line;
    } catch {
      continue;
    }
    if (line.type === "assistant") {
      for (const block of line.message?.content ?? []) {
        const seen = block.type === "tool_use" ? ofTool(block) : block.type === "text" && block.text?.trim() ? { kind: "note" as const, text: block.text.trim() } : null;
        if (seen) entries.push(seen);
      }
    } else if (line.type === "result") {
      result = { ok: line.is_error !== true && line.subtype === "success", text: (line.result ?? (line.subtype === "success" ? "" : line.subtype) ?? "").trim() };
    }
  }
  return { entries, result };
}

function ofTool(block: Block): Seen | null {
  const input = block.input ?? {};
  const str = (key: string): string => (typeof input[key] === "string" ? (input[key] as string) : "");
  const name = block.name ?? "";
  if (name === "Bash") return { kind: "command", text: str("command") };
  if (name === "Write" || name === "Edit" || name === "NotebookEdit") return { kind: "file", text: `${name} ${str("file_path") || str("notebook_path")}` };
  if (name === "WebFetch") return { kind: "visit", text: str("url") };
  if (name === "WebSearch") return { kind: "visit", text: `search: ${str("query")}` };
  if (name.startsWith("mcp__browser__") && str("url")) return { kind: "visit", text: str("url") };
  if (name.startsWith("mcp__")) return { kind: "command", text: `${name.replace(/^mcp__/, "")} ${JSON.stringify(input).slice(0, 300)}` };
  return null;
}

type CodexItem = { type?: string; text?: string; command?: string; query?: string; server?: string; tool?: string; changes?: { path?: string; kind?: string }[] };
type CodexLine = { type?: string; item?: CodexItem; message?: string; error?: { message?: string } };

/**
 * OpenAI's agent: `codex exec --json`. A command is logged when it starts and everything else when it is done.
 * The last thing it said is the result, and the turn ending says whether it worked.
 */
export function parseCodex(text: string, previousMessage: string): Parsed {
  const entries: Seen[] = [];
  let result: Result | null = null;
  let said = previousMessage;
  for (const raw of text.split("\n")) {
    if (!raw.trim()) continue;
    let line: CodexLine;
    try {
      line = JSON.parse(raw) as CodexLine;
    } catch {
      continue;
    }
    const item = line.item ?? {};
    if (line.type === "item.started" && item.type === "command_execution" && item.command) entries.push({ kind: "command", text: item.command });
    else if (line.type === "item.completed") {
      if (item.type === "agent_message" && item.text?.trim()) { said = item.text.trim(); entries.push({ kind: "note", text: said }); }
      else if (item.type === "file_change") { for (const change of item.changes ?? []) if (change.path) entries.push({ kind: "file", text: `${change.kind ?? "change"} ${change.path}` }); }
      else if (item.type === "web_search" && item.query) entries.push({ kind: "visit", text: `search: ${item.query}` });
      else if (item.type === "mcp_tool_call") entries.push({ kind: "command", text: `${item.server ?? "tool"}.${item.tool ?? ""}` });
    } else if (line.type === "turn.completed") result = { ok: true, text: said };
    else if (line.type === "turn.failed" || line.type === "error") result = { ok: false, text: (line.error?.message ?? line.message ?? "the agent failed").trim() };
  }
  return { entries, result };
}
