// Speaking MCP to an app's server, as the worker (plan/58-connections.md). Streamable HTTP only. The 2026-07-28
// revision first: no handshake, the version in each request. A server that does not know it gets `initialize` with
// 2025-11-25 and its session id. The era is kept with the connection, so it is found once.

export const MODERN = "2026-07-28";
export const LEGACY = "2025-11-25";
export type Era = "modern" | "legacy";
/** Where to send, with the sign-in as headers. */
export type Target = { url: string; headers: Record<string, string>; era: Era | null };
export type Reply =
  | { ok: true; result: Record<string, unknown>; era: Era }
  | { ok: false; unauthorized: true; challenge: string | null }
  | { ok: false; error: string; code?: number };

const CLIENT = { name: "Opal", version: "1" };
/** What a server's answer may weigh. */
const ANSWER_MAX = 4 * 1024 * 1024;
const WAIT_MS = 50_000;
type Json = Record<string, unknown>;
const asRecord = (x: unknown): Json | null => (x && typeof x === "object" && !Array.isArray(x) ? (x as Json) : null);

export class McpClient {
  readonly #fetch: typeof fetch;
  /** Legacy session ids, by address. Lost when the object sleeps: a new one is made. */
  readonly #sessions = new Map<string, { id: string | null; version: string }>();
  #n = 0;
  constructor(fetcher: typeof fetch) { this.#fetch = fetcher; }

  /** One request. With no era known yet, finds it: the newer revision, then the older. */
  async request(target: Target, method: string, params: Json = {}): Promise<Reply> {
    if (target.era === "legacy") return this.#legacy(target, method, params, true);
    const modern = await this.#modern(target, method, params);
    if (modern.ok || "unauthorized" in modern || target.era === "modern" || !olderServer(modern)) return modern;
    const legacy = await this.#legacy(target, method, params, true);
    return legacy.ok || "unauthorized" in legacy ? legacy : modern;
  }

  async #modern(target: Target, method: string, params: Json): Promise<Reply> {
    const meta = { ...(asRecord(params._meta) ?? {}), "io.modelcontextprotocol/protocolVersion": MODERN, "io.modelcontextprotocol/clientCapabilities": {}, "io.modelcontextprotocol/clientInfo": CLIENT };
    const headers: Record<string, string> = { "MCP-Protocol-Version": MODERN, "Mcp-Method": method };
    if (method === "tools/call" && typeof params.name === "string") headers["Mcp-Name"] = params.name;
    const sent = await this.#post(target, headers, { jsonrpc: "2.0", id: ++this.#n, method, params: { ...params, _meta: meta } });
    return "result" in sent ? { ok: true, result: sent.result, era: "modern" } : sent;
  }

  async #legacy(target: Target, method: string, params: Json, retry: boolean): Promise<Reply> {
    let session = this.#sessions.get(target.url);
    if (!session) {
      const init = await this.#post(target, {}, { jsonrpc: "2.0", id: ++this.#n, method: "initialize", params: { protocolVersion: LEGACY, capabilities: {}, clientInfo: CLIENT } });
      if (!("result" in init)) return init;
      session = { id: init.session, version: typeof init.result.protocolVersion === "string" ? init.result.protocolVersion : LEGACY };
      this.#sessions.set(target.url, session);
      await this.#post(target, this.#headers(session), { jsonrpc: "2.0", method: "notifications/initialized" }, true).catch(() => null);
    }
    const sent = await this.#post(target, this.#headers(session), { jsonrpc: "2.0", id: ++this.#n, method, params });
    // A session the server forgot: a new one, once.
    if (!("result" in sent) && "status" in sent && sent.status === 404 && session.id && retry) {
      this.#sessions.delete(target.url);
      return this.#legacy(target, method, params, false);
    }
    return "result" in sent ? { ok: true, result: sent.result, era: "legacy" } : sent;
  }

  #headers(session: { id: string | null; version: string }): Record<string, string> {
    return { "MCP-Protocol-Version": session.version, ...(session.id ? { "Mcp-Session-Id": session.id } : {}) };
  }

  forget(url: string): void { this.#sessions.delete(url); }

  async #post(target: Target, extra: Record<string, string>, body: Json, notification = false): Promise<
    { result: Json; session: string | null } | { ok: false; unauthorized: true; challenge: string | null } | { ok: false; error: string; code?: number; status?: number }
  > {
    let answer: Response;
    try {
      answer = await this.#fetch(target.url, {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream", ...target.headers, ...extra },
        body: JSON.stringify(body),
        redirect: "error",
        signal: AbortSignal.timeout(WAIT_MS),
      });
    } catch (cause) {
      return { ok: false, error: `The app's server did not answer: ${cause instanceof Error ? cause.message : String(cause)}`.slice(0, 300) };
    }
    if (answer.status === 401) return { ok: false, unauthorized: true, challenge: answer.headers.get("WWW-Authenticate") };
    if (notification) return { result: {}, session: null };
    const session = answer.headers.get("Mcp-Session-Id");
    const text = await readCapped(answer);
    const message = messageOf(answer.headers.get("Content-Type") ?? "", text, body.id);
    if (message && asRecord(message.error)) {
      const e = asRecord(message.error)!;
      return { ok: false, error: String(e.message ?? "error").slice(0, 300), code: typeof e.code === "number" ? e.code : undefined, status: answer.status };
    }
    if (!answer.ok || !message || !asRecord(message.result)) return { ok: false, error: `The app's server answered ${answer.status}`, status: answer.status };
    return { result: asRecord(message.result)!, session };
  }
}

/** An error that says the server is of the older era: one the newer revision does not define, or a plain HTTP one. */
function olderServer(reply: { error: string; code?: number; status?: number }): boolean {
  if (reply.code === -32022 || reply.code === -32020) return false;
  return reply.status === 400 || reply.status === 404 || reply.status === 405 || reply.code === -32600 || reply.code === -32601 || reply.code === -32000 || reply.code === -32602;
}

async function readCapped(answer: Response): Promise<string> {
  const reader = answer.body?.getReader();
  if (!reader) return "";
  const parts: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > ANSWER_MAX) { await reader.cancel(); break; }
    parts.push(value);
  }
  const all = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) { all.set(p, at); at += p.length; }
  return new TextDecoder().decode(all);
}

/** The answer to our request, from JSON or from an event stream. */
export function messageOf(type: string, text: string, id: unknown): Json | null {
  const parse = (s: string): Json | null => { try { return asRecord(JSON.parse(s)); } catch { return null; } };
  if (!type.includes("text/event-stream")) return parse(text);
  for (const event of text.split(/\r?\n\r?\n/)) {
    const data = event.split(/\r?\n/).filter((l) => l.startsWith("data:")).map((l) => l.slice(5).replace(/^ /, "")).join("\n");
    const m = data ? parse(data) : null;
    if (m && m.id === id && ("result" in m || "error" in m)) return m;
  }
  return null;
}
