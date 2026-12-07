// A conversation with Codex's own app server over stdio (JSON-RPC, one message a line). Used where Opal asks
// Codex for something its CLI does not say: live voice on the ChatGPT sign-in (plan/07-stage-voice-canvas.md).
// The sign-in stays Codex's: a key in the environment is left out, so what answers is the subscription.
import { spawn } from "node:child_process";

type Message = { id?: number | string; method?: string; params?: unknown; result?: unknown; error?: { message?: string } };
/** Answers a request Codex sends to Opal. Its value is the result; a throw is an error reply. */
export type OnRequest = (method: string, params: unknown) => Promise<unknown>;

export type CodexRpc = {
  request<T = unknown>(method: string, params?: unknown): Promise<T>;
  /** Every notification Codex sends, by method. */
  onNotice(fn: (method: string, params: unknown) => void): void;
  onRequest(fn: OnRequest): void;
  /** Called once when Codex goes away, or `close` is called. */
  onEnd(fn: () => void): void;
  close(): void;
  readonly closed: boolean;
};

const env = (): NodeJS.ProcessEnv => { const e = { ...process.env }; delete e.OPENAI_API_KEY; delete e.CODEX_API_KEY; return e; };

/** Starts the app server and says hello. Experimental methods (live voice among them) are asked for. */
export async function openCodexRpc(command: string[], timeoutMs = 10_000): Promise<CodexRpc> {
  const child = spawn(command[0]!, [...command.slice(1), "app-server"], { env: env(), stdio: ["pipe", "pipe", "ignore"] });
  const waiting = new Map<number, { resolve(v: unknown): void; reject(e: Error): void }>();
  const notices: ((method: string, params: unknown) => void)[] = [];
  const ends: (() => void)[] = [];
  let answer: OnRequest = async () => { throw new Error("not handled"); };
  let next = 1;
  let closed = false;
  let buffer = "";

  const write = (message: object): void => { if (!closed) child.stdin.write(`${JSON.stringify(message)}\n`); };
  const end = (): void => {
    if (closed) return;
    closed = true;
    for (const w of waiting.values()) w.reject(new Error("Codex stopped"));
    waiting.clear();
    child.kill();
    for (const fn of ends) fn();
  };
  child.on("error", end);
  child.on("exit", end);
  child.stdin.on("error", end);
  child.stdout.on("data", (chunk: Buffer) => {
    buffer += chunk.toString();
    for (let at = buffer.indexOf("\n"); at >= 0; at = buffer.indexOf("\n")) {
      const line = buffer.slice(0, at);
      buffer = buffer.slice(at + 1);
      let m: Message;
      try { m = JSON.parse(line) as Message; } catch { continue; }
      if (m.method && m.id !== undefined) {
        const id = m.id;
        answer(m.method, m.params).then((result) => write({ id, result }), (e: unknown) => write({ id, error: { code: -32000, message: e instanceof Error ? e.message : String(e) } }));
      } else if (m.method) for (const fn of notices) fn(m.method, m.params);
      else if (typeof m.id === "number" && waiting.has(m.id)) {
        const w = waiting.get(m.id)!;
        waiting.delete(m.id);
        if (m.error) w.reject(new Error(m.error.message || "Codex said no")); else w.resolve(m.result);
      }
    }
  });

  const rpc: CodexRpc = {
    request: <T>(method: string, params?: unknown) => new Promise<T>((resolve, reject) => {
      if (closed) return reject(new Error("Codex stopped"));
      const id = next++;
      waiting.set(id, { resolve: resolve as (v: unknown) => void, reject });
      write({ method, id, ...(params === undefined ? {} : { params }) });
    }),
    onNotice: (fn) => { notices.push(fn); },
    onRequest: (fn) => { answer = fn; },
    onEnd: (fn) => { if (closed) fn(); else ends.push(fn); },
    close: end,
    get closed() { return closed; },
  };
  const timer = setTimeout(end, timeoutMs);
  try {
    await rpc.request("initialize", { clientInfo: { name: "opal", version: "1" }, capabilities: { experimentalApi: true } });
  } finally { clearTimeout(timer); }
  write({ method: "initialized" });
  return rpc;
}
