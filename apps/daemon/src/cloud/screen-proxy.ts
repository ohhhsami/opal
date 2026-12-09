// The screen and the live terminal of a hatchling's cloud computer, relayed to the app. The page talks to the daemon
// and only the daemon holds the cloud token. Watching the screen is view-only here too: input from the page is
// dropped before it leaves this machine. A terminal is the owner's own, so it passes both ways as it is.
import { type IncomingMessage, type Server, STATUS_CODES } from "node:http";
import type { Duplex } from "node:stream";
import { type WebSocket as PageSocket, WebSocketServer } from "ws";
import type { App } from "../app.ts";

const PATH = /^\/api\/cloud\/([\w-]+)\/(screen|shell)\/?$/;
export const SCREEN_PATH = PATH;
/** What a terminal may ask for. The command itself is never the page's to choose. */
const SHELL_QUERY = ["cols", "rows", "do", "agent"];
/** Waking a sleeping machine and starting its desktop can take a while. */
const CONNECT_MS = 60_000;

// Node's own WebSocket takes request headers. The browser typing that is in scope does not know that.
const Upstream = WebSocket as unknown as new (url: string, init: { headers: Record<string, string>; protocols: string[] }) => WebSocket;

type Stage = "version" | "security" | "auth" | "init" | "messages";
type Unit = { size: number; keep: boolean; next?: Stage };

/**
 * Reads the page's side of an RFB (VNC) stream and keeps only what a viewer needs: the handshake, then pixel format (0),
 * encodings (2), update requests (3) and flow control (150, 248). Keys (4, and 255/0), pointer (5), clipboard (6),
 * resize (251) and power (252) are dropped. Anything it cannot size ends the stream, so nothing unread gets through.
 */
export class WatchFilter {
  #stage: Stage = "version";
  #held: Buffer = Buffer.alloc(0);
  #skip = 0;

  /** The bytes to pass on, or null when the stream stopped making sense and must be closed. */
  push(chunk: Buffer): Buffer | null {
    const out: Buffer[] = [];
    let buf = this.#held.length ? Buffer.concat([this.#held, chunk]) : chunk;
    while (buf.length) {
      if (this.#skip) { const n = Math.min(this.#skip, buf.length); this.#skip -= n; buf = buf.subarray(n); continue; }
      const unit = this.#unit(buf);
      if (unit === "bad") return null;
      if (unit === "more") break;
      if (!unit.keep) { this.#skip = unit.size; continue; }
      if (buf.length < unit.size) break;
      out.push(buf.subarray(0, unit.size));
      buf = buf.subarray(unit.size);
      if (unit.next) this.#stage = unit.next;
    }
    this.#held = Buffer.from(buf);
    return Buffer.concat(out);
  }

  /** The next whole unit at the start of `buf`: how long it is and whether a viewer may send it. */
  #unit(buf: Buffer): Unit | "more" | "bad" {
    switch (this.#stage) {
      // Versions 3.7 and 3.8 only: there the client names the security type, so this side alone shows where the handshake ends.
      case "version": return buf.length < 12 ? "more" : /^RFB 003\.00[78]\n$/.test(buf.toString("latin1", 0, 12)) ? { size: 12, keep: true, next: "security" } : "bad";
      // None, or a VNC password. Other types carry their own client messages, which this does not read.
      case "security": return buf[0] === 1 ? { size: 1, keep: true, next: "init" } : buf[0] === 2 ? { size: 1, keep: true, next: "auth" } : "bad";
      case "auth": return { size: 16, keep: true, next: "init" };
      case "init": return { size: 1, keep: true, next: "messages" };
    }
    const need = (n: number, unit: () => Unit | "bad") => (buf.length < n ? "more" : unit());
    switch (buf[0]) {
      case 0: return { size: 20, keep: true };
      case 2: return need(4, () => ({ size: 4 + 4 * buf.readUInt16BE(2), keep: true }));
      case 3: return { size: 10, keep: true };
      case 150: return { size: 10, keep: true };
      case 248: return need(9, () => ({ size: 9 + buf[8]!, keep: true }));
      case 4: return { size: 8, keep: false };
      case 5: return need(2, () => ({ size: buf[1]! & 0x80 ? 7 : 6, keep: false }));
      case 6: return need(8, () => ({ size: 8 + Math.abs(buf.readInt32BE(4)), keep: false }));
      case 251: return need(8, () => ({ size: 8 + 16 * buf[6]!, keep: false }));
      case 252: return { size: 4, keep: false };
      case 255: return need(2, () => (buf[1] === 0 ? { size: 12, keep: false } : "bad"));
      default: return "bad";
    }
  }
}

const refuse = (socket: Duplex, status: number): void => {
  if (!socket.destroyed) socket.end(`HTTP/1.1 ${status} ${STATUS_CODES[status]}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`);
};

/** Close codes one side may send on behalf of the other. */
const relayable = (code: number): boolean => code === 1000 || (code >= 3000 && code <= 4999);

function bridge(page: PageSocket, upstream: WebSocket, control: boolean): void {
  const filter = control ? null : new WatchFilter();
  upstream.addEventListener("message", (event) => {
    if (page.readyState === page.OPEN && event.data instanceof ArrayBuffer) page.send(event.data);
  });
  page.on("message", (data, binary) => {
    if (!binary || upstream.readyState !== WebSocket.OPEN) return;
    const bytes = filter ? filter.push(data as Buffer) : (data as Buffer);
    if (bytes === null) { page.close(1008, "Watching only"); return; }
    if (bytes.length) upstream.send(bytes as Uint8Array<ArrayBuffer>);
  });
  page.on("close", (code, reason) => {
    if (upstream.readyState >= WebSocket.CLOSING) return;
    if (relayable(code)) upstream.close(code, reason.toString()); else upstream.close();
  });
  page.on("error", () => upstream.close());
  upstream.addEventListener("close", (event) => page.close(relayable(event.code) ? event.code : event.wasClean ? 1000 : 1011, event.reason));
}

/** A terminal: keystrokes and resizes one way, output and the exit the other. Text stays text, bytes stay bytes. */
function bridgeShell(page: PageSocket, upstream: WebSocket): void {
  upstream.addEventListener("message", (event) => {
    if (page.readyState !== page.OPEN) return;
    if (typeof event.data === "string") page.send(event.data, { binary: false });
    else page.send(event.data as ArrayBuffer, { binary: true });
  });
  page.on("message", (data, binary) => {
    if (upstream.readyState !== WebSocket.OPEN) return;
    upstream.send(binary ? (data as Uint8Array<ArrayBuffer>) : data.toString());
  });
  page.on("close", () => { if (upstream.readyState < WebSocket.CLOSING) upstream.close(1000); });
  page.on("error", () => upstream.close());
  upstream.addEventListener("close", (event) => page.close(relayable(event.code) ? event.code : event.wasClean ? 1000 : 1011, event.reason));
}

/** Serves `/api/cloud/:hatchling/screen` and `/api/cloud/:hatchling/shell` on the daemon's server. `?control=1` takes over; without it, watching. Returns a function that closes every open screen. */
export function attachScreenProxy(server: Server, app: Pick<App, "services">): () => void {
  const chosen = new WeakMap<IncomingMessage, string>();
  const pages = new WebSocketServer({ noServer: true, handleProtocols: (_offered, req) => chosen.get(req) || false });
  server.on("upgrade", (req, socket, head) => {
    // An address that cannot be read is nobody's: it is dropped here, not thrown where nothing would catch it.
    let url: URL;
    try { url = new URL(req.url ?? "/", "http://x"); } catch { socket.destroy(); return; }
    const [, id, what] = PATH.exec(url.pathname) ?? [];
    // Another listener may own other paths. With none, nobody else will answer.
    if (!id) { if (server.listenerCount("upgrade") === 1) refuse(socket, 404); return; }
    // The same rule as every other request: only this machine, and only as itself.
    const host = (req.headers.host ?? "").split(":")[0];
    if (!["localhost", "127.0.0.1", "[::1]"].includes(host!)) return refuse(socket, 403);
    const origin = req.headers.origin;
    if (origin && !/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)) return refuse(socket, 403);
    // The owner's own cloud, or the shared one as this copy and its signed-in account (reach.ts).
    const cloud = app.services?.cloud;
    if (!cloud?.connected) return refuse(socket, 503);
    const at = cloud.at();
    const control = url.searchParams.get("control") === "1";
    let target: URL;
    try { target = new URL(`${at.url}/h/${id}/${what}${control ? "?control=1" : ""}`); } catch { return refuse(socket, 503); }
    if (what === "shell") for (const name of SHELL_QUERY) { const value = url.searchParams.get(name); if (value) target.searchParams.set(name, value); }
    target.protocol = target.protocol === "http:" ? "ws:" : "wss:";
    const protocols = (req.headers["sec-websocket-protocol"] ?? "").split(",").map((p) => p.trim()).filter(Boolean);

    // The page is accepted only once the cloud side is open, so nothing has to be held back for it.
    // An address or key the socket will not take (a mistyped scheme, a stray character) is a refusal, not a throw.
    let upstream: InstanceType<typeof Upstream>;
    try { upstream = new Upstream(target.href, { headers: at.headers, protocols }); } catch { return refuse(socket, 502); }
    upstream.binaryType = "arraybuffer";
    let bridged = false;
    const timer = setTimeout(() => upstream.close(), CONNECT_MS);
    const failed = (): void => { clearTimeout(timer); if (!bridged) refuse(socket, 502); };
    socket.on("error", () => undefined);
    socket.once("close", () => { if (!bridged) upstream.close(); });
    upstream.addEventListener("error", failed);
    upstream.addEventListener("close", failed);
    upstream.addEventListener("open", () => {
      clearTimeout(timer);
      if (socket.destroyed) return upstream.close();
      bridged = true;
      chosen.set(req, upstream.protocol);
      pages.handleUpgrade(req, socket, head, (page) => (what === "shell" ? bridgeShell(page, upstream) : bridge(page, upstream, control)));
    });
  });
  return () => { for (const page of pages.clients) page.terminate(); pages.close(); };
}
