// The worker's end of the tunnel to the Mac. A request for Opal goes down it and the Mac's answer comes back up,
// its body as it is written, so a stream stays a stream. Design: plan/52-private-links.md.
import { carried, frame, FRAME, TUNNEL_BODY, TUNNEL_CHUNK, unframe, type TunnelDown, type TunnelUp } from "@egg/schema";

/** As much of a WebSocket as the tunnel uses: a worker's, a browser's or a test's. */
export type Wire = {
  send(data: string | ArrayBuffer | ArrayBufferView): void;
  close(code?: number, reason?: string): void;
  addEventListener(type: "message", listener: (event: { data: unknown }) => void): void;
  addEventListener(type: "close" | "error", listener: () => void): void;
};

/** How long the Mac has to begin an answer. */
const ANSWER_MS = 30_000;
/** What every answer through a link carries: nothing of it is kept, by the browser or by anyone between. */
export const UNKEPT: Record<string, string> = { "cache-control": "no-store", "referrer-policy": "no-referrer", "x-robots-tag": "noindex, nofollow" };
const said = (status: number, text: string): Response => new Response(text, { status, headers: { "content-type": "text/plain; charset=utf-8", ...UNKEPT } });
const bytesOf = (data: unknown): Uint8Array | null =>
  data instanceof ArrayBuffer ? new Uint8Array(data) : ArrayBuffer.isView(data) ? new Uint8Array(data.buffer, data.byteOffset, data.byteLength) : null;

type Waiting = { resolve(response: Response): void; timer: ReturnType<typeof setTimeout> };

export class Tunnel {
  readonly #wire: Wire;
  #n = 0;
  #closed = false;
  readonly #waiting = new Map<number, Waiting>();
  readonly #bodies = new Map<number, ReadableStreamDefaultController<Uint8Array>>();
  readonly #sockets = new Map<number, Wire>();

  constructor(wire: Wire, gone: () => void) {
    this.#wire = wire;
    wire.addEventListener("message", (event) => this.#heard(event.data));
    const end = (): void => { if (this.#closed) return; this.#closed = true; this.#drop(); gone(); };
    wire.addEventListener("close", end);
    wire.addEventListener("error", end);
  }

  get open(): boolean { return !this.#closed; }

  /** One request to Opal on the Mac. */
  async fetch(request: Request, path: string): Promise<Response> {
    if (this.#closed) return said(503, "The Mac is not answering.");
    if (Number(request.headers.get("content-length") ?? 0) > TUNNEL_BODY) return said(413, "Too large.");
    const body = request.method === "GET" || request.method === "HEAD" ? null : new Uint8Array(await request.arrayBuffer());
    if (body && body.length > TUNNEL_BODY) return said(413, "Too large.");
    if (this.#closed) return said(503, "The Mac is not answering.");
    const n = ++this.#n;
    const answer = new Promise<Response>((resolve) => {
      const timer = setTimeout(() => { this.#waiting.delete(n); this.#down({ t: "abort", n }); resolve(said(504, "The Mac did not answer.")); }, ANSWER_MS);
      this.#waiting.set(n, { resolve, timer });
    });
    this.#down({ t: "req", n, method: request.method, path, headers: carried(request.headers) });
    if (body) for (let i = 0; i < body.length; i += TUNNEL_CHUNK) this.#send(frame(n, FRAME.body, body.subarray(i, i + TUNNEL_CHUNK)));
    this.#down({ t: "end", n });
    return answer;
  }

  /** A socket the browser opened, joined to the same one on the Mac. */
  socket(browser: Wire, path: string, protocols: string[]): void {
    if (this.#closed) return browser.close(1011, "gone");
    const n = ++this.#n;
    this.#sockets.set(n, browser);
    browser.addEventListener("message", (event) => {
      const bytes = bytesOf(event.data);
      if (bytes) this.#send(frame(n, FRAME.binary, bytes));
      else if (typeof event.data === "string") this.#send(frame(n, FRAME.text, new TextEncoder().encode(event.data)));
    });
    const end = (): void => { if (this.#sockets.delete(n)) this.#down({ t: "ws-close", n }); };
    browser.addEventListener("close", end);
    browser.addEventListener("error", end);
    this.#down({ t: "ws", n, path, protocols });
  }

  /** The link is over: the Mac is told, and everything still open ends. */
  close(): void {
    if (this.#closed) return;
    this.#down({ t: "over" });
    this.#closed = true;
    this.#drop();
    try { this.#wire.close(1000, "over"); } catch { /* already closed */ }
  }

  #heard(data: unknown): void {
    if (typeof data === "string") {
      let up: TunnelUp;
      try { up = JSON.parse(data) as TunnelUp; } catch { return; }
      if (up.t === "res") return this.#answered(up);
      if (up.t === "end") { const body = this.#bodies.get(up.n); this.#bodies.delete(up.n); try { body?.close(); } catch { /* cancelled */ } return; }
      if (up.t === "fail") return this.#failed(up.n);
      if (up.t === "ws-close") { const socket = this.#sockets.get(up.n); this.#sockets.delete(up.n); try { socket?.close(1000); } catch { /* already closed */ } }
      return;
    }
    const bytes = bytesOf(data);
    const got = bytes ? unframe(bytes) : null;
    if (!got) return;
    if (got.kind === FRAME.body) { try { this.#bodies.get(got.n)?.enqueue(got.payload); } catch { /* cancelled */ } return; }
    const socket = this.#sockets.get(got.n);
    if (!socket) return;
    try { socket.send(got.kind === FRAME.text ? new TextDecoder().decode(got.payload) : got.payload); } catch { /* closing */ }
  }

  #answered(up: Extract<TunnelUp, { t: "res" }>): void {
    const waiting = this.#waiting.get(up.n);
    if (!waiting) return;
    this.#waiting.delete(up.n);
    clearTimeout(waiting.timer);
    const status = Number.isInteger(up.status) && up.status >= 200 && up.status <= 599 ? up.status : 502;
    const headers = new Headers();
    for (const [name, value] of carried(up.headers)) { try { headers.append(name, value); } catch { /* not a header */ } }
    for (const [name, value] of Object.entries(UNKEPT)) headers.set(name, value);
    if (status === 204 || status === 205 || status === 304) return waiting.resolve(new Response(null, { status, headers }));
    const n = up.n;
    const body = new ReadableStream<Uint8Array>({
      start: (controller) => void this.#bodies.set(n, controller),
      cancel: () => { if (this.#bodies.delete(n)) this.#down({ t: "abort", n }); },
    });
    waiting.resolve(new Response(body, { status, headers }));
  }

  #failed(n: number): void {
    const waiting = this.#waiting.get(n);
    if (waiting) { this.#waiting.delete(n); clearTimeout(waiting.timer); waiting.resolve(said(502, "The Mac could not answer.")); }
    const body = this.#bodies.get(n);
    this.#bodies.delete(n);
    try { body?.error(new Error("the link broke")); } catch { /* cancelled */ }
  }

  #drop(): void {
    for (const n of [...this.#waiting.keys(), ...this.#bodies.keys()]) this.#failed(n);
    for (const socket of this.#sockets.values()) { try { socket.close(1001, "over"); } catch { /* already closed */ } }
    this.#sockets.clear();
  }

  #down(message: TunnelDown): void { this.#send(JSON.stringify(message)); }
  #send(data: string | Uint8Array): void { try { this.#wire.send(data); } catch { /* the close event ends it */ } }
}
