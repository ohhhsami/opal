// Reads the agent CLI's stream-json output into activity entries and the final result.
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

export function parseStream(text: string): Parsed {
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
      result = { ok: line.is_error !== true && line.subtype === "success", text: (line.result ?? line.subtype ?? "").trim() };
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
