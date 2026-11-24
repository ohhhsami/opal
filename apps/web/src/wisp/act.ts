// Reads what a hatchling is doing from its run events: which shape its cursor takes, and what on screen it is
// working on. Work with no place of its own has no target, and the cursor stays by the line you talk into.
import type { HatchlingKind, RunEvent } from "@egg/schema";
import type { ShapeName } from "./shapes.ts";

export type Target = { page?: string; collection?: string; view?: string; record?: string; stage?: true };
export type Act = { shape: ShapeName; target: Target | null };

/** What each kind of hatchling looks like when it is simply at work. */
const AT_WORK: Record<HatchlingKind, ShapeName> = { first: "think", tidier: "grid", analyst: "bars", reviewer: "eye", grounder: "link", researcher: "web" };

const FILE = /(?:^|\/)(pages|collections|views)\/([\w-]+)\.json$/;
function fileTarget(input: unknown): Target | null {
  const path = (input as { file_path?: unknown; path?: unknown } | null)?.file_path ?? (input as { path?: unknown } | null)?.path;
  const m = typeof path === "string" ? FILE.exec(path) : null;
  if (!m) return null;
  return m[1] === "pages" ? { page: m[2]! } : m[1] === "collections" ? { collection: m[2]! } : { view: m[2]! };
}

function opsTarget(input: unknown): Target | null {
  const op = (input as { ops?: { op?: string; collection?: string; id?: string; from?: string }[] } | null)?.ops?.[0];
  if (!op) return null;
  if (op.collection) return { collection: op.collection };
  const record = op.id ?? op.from;
  return record ? { record } : null;
}

function tool(name: string, input: unknown): Act {
  const egg = name.startsWith("mcp__egg__") ? name.slice(10) : null;
  switch (egg) {
    case "query": { const c = (input as { spec?: { collection?: string } } | null)?.spec?.collection; return { shape: "read", target: c ? { collection: c } : null }; }
    case "ops": return { shape: "data", target: opsTarget(input) };
    case "check": return { shape: "check", target: null };
    case "card": return { shape: "draw", target: { stage: true } };
    case "ask_user": return { shape: "ask", target: null };
    case "stork": return { shape: "stork", target: null };
    case "schema": case "catalogue": return { shape: "read", target: null };
    case "defer": case "no_block_fits": return { shape: "write", target: null };
  }
  if (/^(Bash|BashOutput|KillShell|execute)$/i.test(name)) return { shape: "bash", target: null };
  if (/^(Write|Edit|MultiEdit|NotebookEdit|edit)$/i.test(name)) return { shape: "write", target: fileTarget(input) };
  if (/^(Read|Glob|Grep|LS|read|search)$/i.test(name)) return { shape: "read", target: fileTarget(input) };
  if (/^(WebSearch|WebFetch|fetch)$/i.test(name)) return { shape: "web", target: null };
  if (/^(Task|Agent)$/i.test(name)) return { shape: "split", target: null };
  return { shape: "think", target: null };
}

/** The act an event begins, or null when the event changes nothing you could see. */
export function actOf(event: RunEvent, kind: HatchlingKind = "first"): Act | null {
  switch (event.type) {
    case "thinking_delta": return { shape: AT_WORK[kind], target: null };
    case "text_delta": return { shape: "speak", target: null };
    case "tool_use": return tool(event.name, event.input);
    case "error": return { shape: "fail", target: null };
    case "status":
      if (event.status === "queued" || event.status === "running") return { shape: AT_WORK[kind], target: null };
      if (event.status === "checking") return { shape: "check", target: null };
      if (event.status === "waiting") return { shape: "ask", target: null };
      if (event.status === "done") return { shape: "done", target: null };
      return { shape: "fail", target: null };
    default: return null;
  }
}

/** A finished or failed mark is shown for a moment, then the cursor rests. */
export const LINGER_MS = 1600;
export const isOver = (shape: ShapeName) => shape === "done" || shape === "fail";
