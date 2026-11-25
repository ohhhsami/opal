// The desktop stream. The machine serves its screen as VNC on two local ports: one to watch, one to control. The
// worker picks the port, so a viewer cannot promote itself. The bytes travel the way the terminal's do: a small
// process in the machine joins that port to its own input and output, and the object joins those to the socket.
// A WebSocket opened to a container port was cut by the platform about two seconds in; this path is not.
import type { Scope } from "@egg/schema";
import type { DurableObjectCapability } from "agents/lifecycle";
import { errorText, fail } from "../http.ts";
import { BIN, SCREEN_PORT, USER, WORKSPACE } from "./env.ts";
import type { Machine } from "./machine.ts";

const MAX_OPEN = 4;

/** Joins stdin and stdout to a local TCP port, once the port listens. Bash only, so it needs nothing installed. */
const BRIDGE = `port="$1"
for _ in $(seq 80); do (exec 3<>"/dev/tcp/127.0.0.1/$port") 2>/dev/null && break; sleep 0.25; done
exec 3<>"/dev/tcp/127.0.0.1/$port" || exit 1
cat <&3 &
reader=$!
cat >&3
kill "$reader" 2>/dev/null`;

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
    if (this.#open >= MAX_OPEN) return fail(429, "too many screens are open");
    const port = url.searchParams.get("control") === "1" ? SCREEN_PORT.control : SCREEN_PORT.view;
    // The socket opens at once and the machine wakes behind it, as for the terminal: a wake or a first build takes
    // longer than a connection may wait to be answered. The viewer just waits for the first bytes.
    const [client, server] = Object.values(new WebSocketPair()) as [WebSocket, WebSocket];
    server.binaryType = "arraybuffer";
    server.accept();
    this.#open++;
    let counted = true;
    let gone = false;
    const done = (): void => {
      if (!counted) return;
      counted = false;
      this.#open--;
      this.#machine.touch();
    };
    server.addEventListener("close", () => { gone = true; done(); });
    void this.#start(server, port, internet, () => gone, done);
    const headers = new Headers();
    // noVNC may offer "binary". The stream is binary either way.
    if ((request.headers.get("Sec-WebSocket-Protocol") ?? "").split(",").map((p) => p.trim()).includes("binary")) headers.set("Sec-WebSocket-Protocol", "binary");
    return new Response(null, { status: 101, webSocket: client, headers });
  }

  async #start(socket: WebSocket, port: number, internet: Scope["internet"], gone: () => boolean, done: () => void): Promise<void> {
    const machine = this.#machine;
    try {
      await machine.wake();
      await this.#woke();
      if (gone()) return;
      // A hatchling with internet gets its browser on the desktop, ready for the owner to sign in.
      await machine.detach([`${BIN}/${internet === false ? "egg-desktop" : "egg-browser"}`]);
      const program = await machine.container.exec(["bash", "-c", BRIDGE, "egg-vnc", String(port)], { cwd: WORKSPACE, env: machine.env(), user: USER, stdin: "pipe" });
      if (gone()) { program.kill(15); return; }
      const keys = (program.stdin as WritableStream<Uint8Array>).getWriter();
      socket.addEventListener("message", (event: MessageEvent) => {
        machine.touch();
        if (typeof event.data !== "string") void keys.write(new Uint8Array(event.data as ArrayBuffer)).catch(() => undefined);
      });
      socket.addEventListener("close", () => { void keys.close().catch(() => undefined); program.kill(15); });
      const reader = (program.stdout as ReadableStream<Uint8Array>).getReader();
      try {
        for (;;) {
          const { done: ended, value } = await reader.read();
          if (ended) break;
          socket.send(value);
        }
      } catch {
        // The socket closed under us, or the machine stopped.
      }
      try { socket.close(1000, "the screen ended"); } catch { /* Already closed. */ }
      done();
    } catch (cause) {
      try { socket.close(1011, `the machine is not available: ${errorText(cause)}`.slice(0, 120)); } catch { /* Already closed. */ }
      done();
    }
  }
}
