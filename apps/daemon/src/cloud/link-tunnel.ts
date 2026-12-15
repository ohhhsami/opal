// The Mac's end of a private link to Opal. The worker hosts the link; what a browser asks through it comes down this
// socket, is asked of Opal's own address on this Mac, and the answer goes back up as it is written. The socket is
// opened by this side, for one link, and closes when the link ends or its five minutes are up, whichever is first.
// Design: plan/52-private-links.md.
import { frame, FRAME, type Header, LINK_MS, linkCarries, linkJoins, TUNNEL_CHUNK, type TunnelDown, type TunnelUp, unframe } from "@egg/schema";

type Init = { headers?: Record<string, string>; protocols?: string[] };
// Node's own WebSocket takes request headers. The browser typing that is in scope does not know that.
const Socket = WebSocket as unknown as new (url: string, init: Init) => WebSocket;

export type TunnelDeps = {
  /** Where the tunnel for that link opens, and what it says to be let in. */
  at(id: string): { url: string; token: string; headers?: Record<string, string> };
  /** Opal's own address on this Mac. null while it is not serving. */
  base(): string | null;
  connect?(url: string, init: Init): WebSocket;
  now?(): number;
};

type Asked = { method: string; path: string; headers: Header[]; body: Uint8Array[] };
type Joined = { socket: WebSocket; early: (string | Uint8Array<ArrayBuffer>)[] | null };

const PING_MS = 30_000;
const RETRY_MS = 1000;
/** A link that ended answers no tunnel: after this many refusals in a row the Mac stops asking. */
const TRIES = 4;
/** Above this much unsent, a body waits for the socket. */
const FULL = 4 * 1024 * 1024;

export class LinkTunnel {
  private d: TunnelDeps;
  private id: string | null = null;
  private until = 0;
  private socket: WebSocket | null = null;
  private tries = 0;
  private end: ReturnType<typeof setTimeout> | null = null;
  private retry: ReturnType<typeof setTimeout> | null = null;
  private ping: ReturnType<typeof setInterval> | null = null;
  private asked = new Map<number, Asked>();
  private running = new Map<number, AbortController>();
  private joined = new Map<number, Joined>();

  constructor(deps: TunnelDeps) { this.d = deps; }

  /** The link this Mac is answering now. */
  get live(): string | null { return this.id; }

  /** A link was made: answer it until `until`, and never longer than a link lives. */
  open(id: string, until: number): void {
    this.close();
    const now = this.now();
    this.id = id;
    this.until = Math.min(until, now + LINK_MS);
    this.tries = 0;
    this.end = setTimeout(() => this.close(), Math.max(0, this.until - now));
    this.connect();
  }

  /** The link is over on this side: nothing more is answered through it. */
  close(): void {
    this.id = null;
    if (this.end) clearTimeout(this.end);
    if (this.retry) clearTimeout(this.retry);
    this.end = this.retry = null;
    const socket = this.socket;
    this.socket = null;
    this.drop();
    try { socket?.close(); } catch { /* already closed */ }
  }

  private now(): number { return this.d.now?.() ?? Date.now(); }
  private dial(url: string, init: Init): WebSocket { return this.d.connect ? this.d.connect(url, init) : new Socket(url, init); }

  private connect(): void {
    const id = this.id;
    if (!id) return;
    let socket: WebSocket;
    try {
      const { url, token, headers } = this.d.at(id);
      socket = this.dial(url, { headers: { ...headers, authorization: `Bearer ${token}` } });
    } catch { return this.again(); }
    socket.binaryType = "arraybuffer";
    this.socket = socket;
    // A socket that was replaced has nothing more to say here.
    const mine = (): boolean => this.socket === socket;
    socket.addEventListener("open", () => {
      if (!mine()) return;
      this.tries = 0;
      this.ping = setInterval(() => { try { socket.send("ping"); } catch { /* the close event ends it */ } }, PING_MS);
    });
    socket.addEventListener("message", (e) => { if (mine()) this.heard(socket, e.data); });
    const gone = (): void => { if (!mine()) return; this.socket = null; this.drop(); this.again(); };
    socket.addEventListener("close", gone);
    socket.addEventListener("error", () => { try { socket.close(); } catch { /* already closed */ } gone(); });
  }

  private again(): void {
    if (!this.id || this.retry) return;
    if (++this.tries > TRIES || this.now() >= this.until) return this.close();
    this.retry = setTimeout(() => { this.retry = null; this.connect(); }, RETRY_MS);
  }

  /** Everything in flight ends with the socket it was on. */
  private drop(): void {
    if (this.ping) clearInterval(this.ping);
    this.ping = null;
    for (const stop of this.running.values()) stop.abort();
    for (const { socket } of this.joined.values()) { try { socket.close(); } catch { /* already closed */ } }
    this.asked.clear();
    this.running.clear();
    this.joined.clear();
  }

  private heard(tunnel: WebSocket, data: unknown): void {
    if (typeof data === "string") {
      let down: TunnelDown;
      try { down = JSON.parse(data) as TunnelDown; } catch { return; }
      if (down.t === "req") return void this.asked.set(down.n, { method: down.method, path: down.path, headers: down.headers, body: [] });
      if (down.t === "end") { const asked = this.asked.get(down.n); this.asked.delete(down.n); if (asked) void this.answer(tunnel, down.n, asked); return; }
      if (down.t === "abort") { this.asked.delete(down.n); this.running.get(down.n)?.abort(); return; }
      if (down.t === "ws") return this.join(tunnel, down.n, down.path, down.protocols);
      if (down.t === "ws-close") { const held = this.joined.get(down.n); this.joined.delete(down.n); try { held?.socket.close(); } catch { /* already closed */ } return; }
      if (down.t === "over") this.close();
      return;
    }
    const got = data instanceof ArrayBuffer || data instanceof Uint8Array ? unframe(data) : null;
    if (!got) return;
    if (got.kind === FRAME.body) return void this.asked.get(got.n)?.body.push(got.payload);
    const held = this.joined.get(got.n);
    if (!held) return;
    const out = got.kind === FRAME.text ? new TextDecoder().decode(got.payload) : new Uint8Array(got.payload);
    if (held.early) held.early.push(out);
    else try { held.socket.send(out); } catch { /* closing */ }
  }

  /** One request, asked of Opal here. What a link never carries is refused on this side too. */
  private async answer(tunnel: WebSocket, n: number, asked: Asked): Promise<void> {
    const up = (message: TunnelUp): void => { try { tunnel.send(JSON.stringify(message)); } catch { /* the close event ends it */ } };
    const base = this.d.base();
    if (!base || !linkCarries(asked.path)) {
      up({ t: "res", n, status: base ? 403 : 503, headers: [] });
      return up({ t: "end", n });
    }
    const stop = new AbortController();
    this.running.set(n, stop);
    try {
      const bodiless = asked.method === "GET" || asked.method === "HEAD";
      const res = await fetch(base + asked.path, { method: asked.method, headers: asked.headers, body: bodiless ? undefined : Buffer.concat(asked.body), redirect: "manual", signal: stop.signal });
      up({ t: "res", n, status: res.status, headers: [...res.headers] });
      if (res.body) for await (const chunk of res.body as unknown as AsyncIterable<Uint8Array>) {
        for (let i = 0; i < chunk.length; i += TUNNEL_CHUNK) tunnel.send(frame(n, FRAME.body, chunk.subarray(i, i + TUNNEL_CHUNK)));
        while (tunnel.bufferedAmount > FULL && tunnel.readyState === 1 && !stop.signal.aborted) await new Promise((r) => setTimeout(r, 15));
      }
      up({ t: "end", n });
    } catch {
      if (!stop.signal.aborted) up({ t: "fail", n });
    } finally {
      if (this.running.get(n) === stop) this.running.delete(n);
    }
  }

  /** The one socket a link carries, joined to the same one here. */
  private join(tunnel: WebSocket, n: number, path: string, protocols: string[]): void {
    const closed = (): void => { try { tunnel.send(JSON.stringify({ t: "ws-close", n } satisfies TunnelUp)); } catch { /* the close event ends it */ } };
    const base = this.d.base();
    if (!base || !linkJoins(path)) return closed();
    let socket: WebSocket;
    try { socket = this.dial(base.replace(/^http/, "ws") + path, { protocols }); } catch { return closed(); }
    socket.binaryType = "arraybuffer";
    const held: Joined = { socket, early: [] };
    this.joined.set(n, held);
    socket.addEventListener("open", () => {
      for (const message of held.early ?? []) { try { socket.send(message); } catch { /* closing */ } }
      held.early = null;
    });
    socket.addEventListener("message", (e) => {
      if (this.joined.get(n) !== held) return;
      const data: unknown = e.data;
      try { tunnel.send(typeof data === "string" ? frame(n, FRAME.text, new TextEncoder().encode(data)) : frame(n, FRAME.binary, new Uint8Array(data as ArrayBuffer))); } catch { /* the close event ends it */ }
    });
    const gone = (): void => { if (this.joined.get(n) !== held) return; this.joined.delete(n); closed(); };
    socket.addEventListener("close", gone);
    socket.addEventListener("error", gone);
  }
}
