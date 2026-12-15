// Live voice through Codex on the ChatGPT sign-in (plan/07-stage-voice-canvas.md). Codex's thread is the drawer:
// each tool call it makes waits in the daemon until this page polls, runs it and answers on the next poll.
// Text for the voice goes the same way, since Codex speaks its own events on the channel, not GPT-Live's.
import type { ToolCallHandler, VoiceEvent } from "./contract.ts";
import type { LinkDeps } from "./gpt-live-link.ts";

type Call = { id?: unknown; name?: unknown; args?: unknown };
type Answer = { id: string; result?: unknown; error?: string };
export type Heard = { type: "user" | "assistant"; delta: string };
export type SaidRole = "user" | "developer" | "speech";

export type CodexRelay = {
  /** Typed by the owner, a note for the voice alone, or words for it to say. */
  say(role: SaidRole, text: string): void;
  /** Stops polling and ends the session in the daemon. */
  stop(): void;
};

/** Polls that fail in a row before the session counts as lost. */
export const RELAY_FAILURES = 3;

export function codexRelay(o: {
  calls: string;
  fetch: LinkDeps["fetch"];
  sleep: (ms: number) => Promise<void>;
  onToolCall: ToolCallHandler;
  currentResult?: (value: unknown) => unknown;
  onEvent: (event: VoiceEvent) => void;
  /** Tool names the page can run. Others are refused. */
  allowed?: string[];
  onHeard: (heard: Heard) => void;
  onClosed: (reason: string) => void;
}): CodexRelay {
  let alive = true;
  const pending: Answer[] = [];
  const post = (url: string, body: unknown) => o.fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });

  async function run(call: Call): Promise<Answer | null> {
    if (typeof call.id !== "string") return null;
    const id = call.id, name = String(call.name ?? "");
    try {
      if (o.allowed && !o.allowed.includes(name)) throw new Error(`unknown tool: ${name}`);
      const args = call.args ?? {};
      o.onEvent({ type: "tool", phase: "start", id, name, args });
      const result = await o.onToolCall(name, args);
      o.onEvent({ type: "tool", phase: "done", id, name, result });
      return { id, result };
    } catch (cause) {
      const error = cause instanceof Error ? cause.message : String(cause);
      o.onEvent({ type: "tool", phase: "failed", id, name, error });
      return { id, error };
    }
  }

  async function loop() {
    let failures = 0;
    while (alive) {
      const answers = pending.splice(0);
      let polled: { calls?: Call[]; heard?: Heard[]; closed?: boolean };
      try {
        // Another call in the batch or a failed poll can hold an old result.
        if (o.currentResult) for (const a of answers) if ("result" in a) a.result = o.currentResult(a.result);
        const response = await post(o.calls, { answers });
        if (!response.ok) throw new Error(String(response.status));
        polled = (await response.json()) as typeof polled;
        failures = 0;
      } catch {
        pending.unshift(...answers);
        if (++failures >= RELAY_FAILURES) return void (alive && (alive = false, o.onClosed("connection_lost")));
        await o.sleep(500 * failures);
        continue;
      }
      if (!alive) return;
      for (const h of polled.heard ?? []) if (h && typeof h.delta === "string" && h.delta) o.onHeard({ type: h.type === "user" ? "user" : "assistant", delta: h.delta });
      if (polled.closed) { alive = false; return o.onClosed("closed"); }
      const done = await Promise.all((polled.calls ?? []).map(run));
      if (alive) pending.push(...done.filter((a): a is Answer => a !== null));
    }
  }
  void loop();

  return {
    say(role, text) {
      const t = text.trim();
      if (alive && t) void post(`${o.calls}/text`, { role, text: t }).catch(() => undefined);
    },
    stop() {
      if (!alive) return;
      alive = false;
      void post(`${o.calls}/stop`, {}).catch(() => undefined);
    },
  };
}
