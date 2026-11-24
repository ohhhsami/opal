// The desktop stream. The machine serves its screen as VNC over WebSocket on two ports: one to watch, one to control.
// The worker picks the port, so a viewer cannot promote itself.
import type { Scope } from "@egg/schema";
import type { DurableObjectCapability } from "agents/lifecycle";
import { errorText, fail } from "../http.ts";
import { BIN, SCREEN_PORT } from "./env.ts";
import type { Machine } from "./machine.ts";

/** Claims the screen upgrade before the Agents SDK treats it as one of its own client connections. */
export class Screen implements DurableObjectCapability {
  readonly #machine: Machine;
  readonly #internet: () => Scope["internet"] | null;
  readonly #woke: () => Promise<void>;
  #open = 0;

  /** `internet` answers null for a hatchling that was never provisioned. */
  constructor(machine: Machine, internet: () => Scope["internet"] | null, woke: () => Promise<void>) {
    this.#machine = machine;
    this.#internet = internet;
    this.#woke = woke;
  }

  /** Sockets open right now. An open screen counts as activity, so the machine stays awake while watched. */
  get watchers(): number {
    return this.#open;
  }

  async onWebSocketUpgrade({ request }: { request: Request }): Promise<Response | undefined> {
    const url = new URL(request.url);
    if (!/^\/h\/[^/]+\/screen\/?$/.test(url.pathname)) return undefined;
    const internet = this.#internet();
    if (internet === null) return fail(404, "not provisioned");
    const port = url.searchParams.get("control") === "1" ? SCREEN_PORT.control : SCREEN_PORT.view;
    try {
      await this.#machine.wake();
      await this.#woke();
      // A hatchling with internet gets its browser on the desktop, ready for the owner to sign in.
      await this.#machine.detach([`${BIN}/${internet === false ? "egg-desktop" : "egg-browser"}`]);
      const upstream = await this.#connect(port, request);
      return upstream?.webSocket ? this.#bridge(upstream) : fail(502, "the screen did not start");
    } catch (cause) {
      return fail(503, "the machine is not available", errorText(cause));
    }
  }

  /** The desktop takes a moment to listen after it starts. */
  async #connect(port: number, request: Request): Promise<Response | null> {
    const headers = new Headers({ Upgrade: "websocket", Connection: "Upgrade" });
    const protocol = request.headers.get("Sec-WebSocket-Protocol");
    if (protocol) headers.set("Sec-WebSocket-Protocol", protocol);
    for (let attempt = 0; attempt < 20; attempt++) {
      try {
        const response = await this.#machine.container.getTcpPort(port).fetch("http://container/websockify", { headers, signal: AbortSignal.timeout(2_000) });
        if (response.webSocket) return response;
        await response.body?.cancel();
      } catch {
        // Not listening yet.
      }
      await scheduler.wait(500);
    }
    return null;
  }

  #bridge(upstream: Response): Response {
    const inner = upstream.webSocket!;
    const [client, server] = Object.values(new WebSocketPair()) as [WebSocket, WebSocket];
    inner.binaryType = "arraybuffer";
    server.binaryType = "arraybuffer";
    inner.accept();
    server.accept();
    this.#open++;
    let counted = true;
    const relay = (from: WebSocket, to: WebSocket): void => {
      from.addEventListener("message", (event) => {
        try {
          to.send(event.data);
        } catch {
          from.close(1011, "The other side closed");
        }
      });
      from.addEventListener("close", (event) => {
        if (counted) {
          counted = false;
          this.#open--;
          this.#machine.touch();
        }
        try {
          to.close(event.code === 1005 || event.code === 1006 ? 1000 : event.code, event.reason);
        } catch {
          // Already closed.
        }
      });
    };
    relay(server, inner);
    relay(inner, server);
    const headers = new Headers();
    const protocol = upstream.headers.get("Sec-WebSocket-Protocol");
    if (protocol) headers.set("Sec-WebSocket-Protocol", protocol);
    return new Response(null, { status: 101, webSocket: client, headers });
  }
}
