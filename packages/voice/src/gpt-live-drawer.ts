// Runs the drawer's function calls in the page and hands the results back, under Responses delegation.
import type { ToolCallHandler, VoiceEvent } from "./contract.ts";
import type { ServerEvent } from "./gpt-live-link.ts";

export type DrawerRunner = {
  /** One event unwrapped from a `response.event` envelope. */
  handle(delegationId: string, event: ServerEvent): void;
  /** The link is gone: results still running are dropped. */
  stop(): void;
};

type Round = { open: number; answered: number; finished: boolean; pending?: boolean; timer: ReturnType<typeof setTimeout> | null };
type Call = { type?: unknown; call_id?: unknown; name?: unknown; arguments?: unknown };

const FINISHED = new Set(["response.completed", "response.done", "response.incomplete", "response.failed"]);
export const pendingReply = (result: unknown): result is { pending: true; operation?: unknown } =>
  typeof result === "object" && result !== null && "pending" in result && result.pending === true;
/** If the response never reports its end, resume this long after the last result. */
export const RESUME_AFTER_MS = 1500;

const asText = (result: unknown): string => (result === undefined ? '{"ok":true}' : typeof result === "string" ? result : JSON.stringify(result));

function parseArgs(raw: unknown): unknown {
  if (typeof raw !== "string") return raw ?? {};
  try {
    return raw.trim() ? JSON.parse(raw) : {};
  } catch {
    throw new Error("arguments were not valid JSON");
  }
}

export function drawerRunner(options: {
  send: (type: string, body?: Record<string, unknown>) => void;
  onToolCall: ToolCallHandler;
  currentResult?: (value: unknown) => unknown;
  onEvent: (event: VoiceEvent) => void;
  /** Tool names the page can run. Others are refused. */
  allowed?: string[];
  resumeAfterMs?: number;
}): DrawerRunner {
  const rounds = new Map<string, Round>();
  const seen = new Set<string>();
  let alive = true;

  const wait = (round: Round) => {
    if (round.timer) clearTimeout(round.timer);
    round.timer = null;
  };
  const resume = (key: string) => {
    const round = rounds.get(key);
    if (!round) return;
    wait(round);
    rounds.delete(key);
    // The thinker will send its own reply. Asking for another answer here invites a guess (E10).
    if (alive && !round.pending) options.send("response.create");
  };
  /** Resume once every call of the round is answered and the response has ended. */
  const settle = (key: string) => {
    const round = rounds.get(key);
    if (!round || round.open > 0 || round.answered === 0) return;
    if (round.finished) return resume(key);
    wait(round);
    round.timer = setTimeout(() => resume(key), options.resumeAfterMs ?? RESUME_AFTER_MS);
  };

  async function run(key: string, id: string, call: Call) {
    const name = String(call.name ?? "");
    let output: string;
    try {
      if (options.allowed && !options.allowed.includes(name)) throw new Error(`unknown tool: ${name}`);
      const args = parseArgs(call.arguments);
      options.onEvent({ type: "tool", phase: "start", id, name, args });
      const value = await options.onToolCall(name, args);
      const result = alive && options.currentResult ? options.currentResult(value) : value;
      const round = rounds.get(key);
      if (round && (name === "ask_thinker" || name === "answer_handoff") && pendingReply(result)) round.pending = true;
      output = asText(result);
      options.onEvent({ type: "tool", phase: "done", id, name, result });
    } catch (cause) {
      const error = cause instanceof Error ? cause.message : String(cause);
      output = JSON.stringify({ error });
      options.onEvent({ type: "tool", phase: "failed", id, name, error });
    }
    if (!alive) return;
    options.send("response.item.create", { item: { type: "function_call_output", call_id: id, output } });
    const round = rounds.get(key);
    if (!round) return;
    round.open--;
    round.answered++;
    settle(key);
  }

  return {
    handle(key, event) {
      if (!alive) return;
      if (event.type === "response.output_item.done") {
        const call = (event.item ?? {}) as Call;
        if (call.type !== "function_call" || typeof call.call_id !== "string" || seen.has(call.call_id)) return;
        seen.add(call.call_id);
        const round = rounds.get(key) ?? { open: 0, answered: 0, finished: false, timer: null };
        rounds.set(key, round);
        round.open++;
        wait(round);
        void run(key, call.call_id, call);
      } else if (FINISHED.has(event.type)) {
        if (event.type === "response.failed") options.onEvent({ type: "error", message: "the drawer's response failed", code: "response_failed", fatal: false });
        const round = rounds.get(key);
        if (!round) return;
        round.finished = true;
        settle(key);
      }
    },
    stop() {
      alive = false;
      for (const round of rounds.values()) wait(round);
      rounds.clear();
    },
  };
}
