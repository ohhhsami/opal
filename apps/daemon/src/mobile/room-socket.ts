// The Mac's socket to its room on the worker. It signs who it is with the host key each time it opens, and opens
// again while it is wanted. plan/57-phone-app.md, "The room".
import { hostText, type HostDown, type HostUp } from "@egg/schema/mobile";
import { signText } from "@egg/schema/mobile-seal";
import type { HostKey } from "./store.ts";

type Init = { headers?: Record<string, string> };
// Node's own WebSocket takes request headers. The browser typing that is in scope does not know that.
const Socket = WebSocket as unknown as new (url: string, init: Init) => WebSocket;

export type RoomSocketDeps = {
  /** The network the room is on, or null while there is none. */
  network(): string | null;
  host(): Promise<HostKey>;
  heard(down: HostDown): void;
  now?(): number;
  connect?(url: string, init: Init): WebSocket;
};

const PING_MS = 30_000;
const RETRY_MS = [1000, 5000, 30_000, 120_000];

export class RoomSocket {
  #d: RoomSocketDeps;
  #socket: WebSocket | null = null;
  #wanted = false;
  #tries = 0;
  #retry: ReturnType<typeof setTimeout> | null = null;
  #ping: ReturnType<typeof setInterval> | null = null;

  constructor(deps: RoomSocketDeps) { this.#d = deps; }

  get open(): boolean { return this.#socket?.readyState === WebSocket.OPEN; }

  /** The room's address for this Mac, as a phone reads it from the QR code. */
  async room(): Promise<string | null> {
    const network = this.#d.network();
    return network ? `${network.replace(/\/+$/, "")}/m/${(await this.#d.host()).mac}` : null;
  }

  want(on: boolean): void {
    if (on === this.#wanted) return;
    this.#wanted = on;
    if (on) { this.#tries = 0; void this.#connect(); } else this.#close();
  }

  send(up: HostUp): boolean {
    if (!this.open) return false;
    this.#socket!.send(JSON.stringify(up));
    return true;
  }

  async #connect(): Promise<void> {
    const room = await this.room().catch(() => null);
    if (!this.#wanted || this.#socket) return;
    if (!room) return this.#again();
    const host = await this.#d.host();
    const at = (this.#d.now ?? Date.now)();
    const init: Init = { headers: { "x-opal-key": host.pub, "x-opal-at": String(at), "x-opal-sig": await signText(host.key, hostText(host.mac, at)) } };
    const url = `${room.replace(/^http/, "ws")}/host`;
    const socket = this.#d.connect ? this.#d.connect(url, init) : new Socket(url, init);
    this.#socket = socket;
    socket.addEventListener("open", () => {
      this.#tries = 0;
      this.#ping = setInterval(() => { try { socket.send("ping"); } catch { /* closing */ } }, PING_MS);
    });
    socket.addEventListener("message", (event) => {
      if (typeof event.data !== "string" || event.data === "pong") return;
      try { this.#d.heard(JSON.parse(event.data) as HostDown); } catch { /* not for us */ }
    });
    socket.addEventListener("close", () => {
      if (this.#socket !== socket) return;
      this.#stopTimers();
      this.#socket = null;
      this.#again();
    });
    socket.addEventListener("error", () => { /* close follows */ });
  }

  #again(): void {
    if (!this.#wanted || this.#retry) return;
    const wait = RETRY_MS[Math.min(this.#tries++, RETRY_MS.length - 1)]!;
    this.#retry = setTimeout(() => { this.#retry = null; void this.#connect(); }, wait);
  }

  #stopTimers(): void {
    if (this.#ping) clearInterval(this.#ping);
    this.#ping = null;
  }

  #close(): void {
    this.#stopTimers();
    if (this.#retry) clearTimeout(this.#retry);
    this.#retry = null;
    const socket = this.#socket;
    this.#socket = null;
    try { socket?.close(1000, "done"); } catch { /* already closed */ }
  }
}
