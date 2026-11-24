// A live terminal: a program on a pseudo-terminal in the machine, joined to a WebSocket. The owner types into it
// as into any terminal, which is what an agent's own sign-in needs. The protocol is in @egg/schema, at SHELL_KINDS.
import { CLOUD_AGENTS, SHELL_KINDS, type CloudAgent, type ShellKind } from "@egg/schema";
import type { DurableObjectCapability } from "agents/lifecycle";
import { errorText, fail } from "../http.ts";
import { BIN, USER, WORKSPACE } from "./env.ts";
import type { Machine } from "./machine.ts";
import { SIGN_IN } from "./sign-in.ts";

const MAX_OPEN = 4;
const HANGUP = 1;
const SHELL = ["bash", "--rcfile", `${BIN}/egg-shellrc`, "-i"];
const clamp = (value: unknown, low: number, high: number, otherwise: number): number => {
  const n = value === null || value === "" ? NaN : Math.floor(Number(value));
  return Number.isFinite(n) ? Math.min(high, Math.max(low, n)) : otherwise;
};

export type Session = { kind: ShellKind; agent: CloudAgent | null; command: string[]; cols: number; rows: number };

/** What a request asks for, or null when it asks for something this does not run. Only fixed commands: none comes from the page. */
export function sessionFrom(query: URLSearchParams): Session | null {
  const kind = (query.get("do") ?? "shell") as ShellKind;
  if (!SHELL_KINDS.includes(kind)) return null;
  const size = { cols: clamp(query.get("cols"), 20, 400, 80), rows: clamp(query.get("rows"), 5, 200, 24) };
  if (kind === "shell") return { kind, agent: null, command: SHELL, ...size };
  const agent = query.get("agent") as CloudAgent;
  if (!CLOUD_AGENTS.includes(agent)) return null;
  return { kind, agent, command: kind === "sign-in" ? SIGN_IN[agent].in : SIGN_IN[agent].out, ...size };
}

/** A text frame from the page. Anything but a sane resize is ignored. */
export function resizeFrom(text: string): { cols: number; rows: number } | null {
  try {
    const m = JSON.parse(text) as { type?: unknown; cols?: unknown; rows?: unknown };
    return m.type === "resize" ? { cols: clamp(m.cols, 20, 400, 80), rows: clamp(m.rows, 5, 200, 24) } : null;
  } catch {
    return null;
  }
}

type Socket = Pick<WebSocket, "send" | "close" | "addEventListener">;
type Program = Pick<ExecProcess, "stdin" | "stdout" | "exitCode" | "kill" | "resize">;

/** Joins a program to a socket until either ends. `touched` is called on every keystroke; `ended` once, at the end. */
export function join(socket: Socket, program: Program, touched: () => void, ended: () => void): void {
  const keys = (program.stdin as WritableStream<Uint8Array>).getWriter();
  let over = false;
  const finish = (): void => {
    if (over) return;
    over = true;
    ended();
  };
  socket.addEventListener("message", (event: MessageEvent) => {
    if (over) return;
    touched();
    if (typeof event.data === "string") {
      const size = resizeFrom(event.data);
      if (size) program.resize(size.cols, size.rows);
      return;
    }
    void keys.write(new Uint8Array(event.data as ArrayBuffer)).catch(() => undefined);
  });
  socket.addEventListener("close", () => {
    // Hanging up is what closing a terminal window does: the shell and what it started end with it.
    if (!over) program.kill(HANGUP);
    finish();
  });
  void (async () => {
    const reader = (program.stdout as ReadableStream<Uint8Array>).getReader();
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        socket.send(value);
      }
    } catch {
      // The socket closed under us, or the machine stopped. Either way the program is over for this page.
    }
    const code = await program.exitCode.catch(() => -1);
    if (!over) {
      try {
        socket.send(JSON.stringify({ type: "exit", code }));
        socket.close(1000, "ended");
      } catch {
        // Already closed.
      }
    }
    finish();
  })();
}

export type ShellHooks = {
  provisioned(): boolean;
  /** Keeps the idle check going while the machine is up. */
  woke(): Promise<void>;
  /** A session ended. After a sign-in or sign-out, what the machine is signed in to may have changed. */
  ended(session: Session): void;
};

/** Claims the terminal upgrade before the Agents SDK treats it as one of its own client connections. */
export class Shell implements DurableObjectCapability {
  readonly #machine: Machine;
  readonly #hooks: ShellHooks;
  #open = 0;

  constructor(machine: Machine, hooks: ShellHooks) {
    this.#machine = machine;
    this.#hooks = hooks;
  }

  /** Terminals open right now. An open terminal counts as activity, so the machine stays awake under it. */
  get open(): number {
    return this.#open;
  }

  async onWebSocketUpgrade({ request }: { request: Request }): Promise<Response | undefined> {
    const url = new URL(request.url);
    if (!/^\/h\/[^/]+\/shell\/?$/.test(url.pathname)) return undefined;
    if (!this.#hooks.provisioned()) return fail(404, "not provisioned");
    const session = sessionFrom(url.searchParams);
    if (!session) return fail(400, "unknown terminal");
    if (this.#open >= MAX_OPEN) return fail(429, "too many terminals are open");
    // The socket opens at once and the machine wakes behind it. A machine that has to build itself takes
    // minutes, which is longer than a connection may wait to be answered.
    const [client, server] = Object.values(new WebSocketPair()) as [WebSocket, WebSocket];
    server.binaryType = "arraybuffer";
    server.accept();
    this.#open++;
    let gone = false;
    let started = false;
    let counted = true;
    const done = (): void => {
      if (!counted) return;
      counted = false;
      this.#open--;
      this.#machine.touch();
      this.#hooks.ended(session);
    };
    server.addEventListener("close", () => {
      gone = true;
      // Before the program started there is nothing else to end it.
      if (!started) done();
    });
    void this.#start(server, session, () => gone, () => (started = true), done);
    return new Response(null, { status: 101, webSocket: client });
  }

  async #start(socket: WebSocket, session: Session, gone: () => boolean, begun: () => void, done: () => void): Promise<void> {
    const machine = this.#machine;
    try {
      await machine.wake();
      await this.#hooks.woke();
      if (gone()) return;
      const program = await machine.container.exec(session.command, { cwd: WORKSPACE, env: machine.env(), user: USER, pty: { cols: session.cols, rows: session.rows }, stdin: "pipe" });
      if (gone()) {
        program.kill(HANGUP);
        return;
      }
      begun();
      socket.send(JSON.stringify({ type: "ready" }));
      join(socket, program, () => machine.touch(), done);
    } catch (cause) {
      try {
        socket.send(JSON.stringify({ type: "error", text: errorText(cause) }));
        socket.close(1011, "the machine is not available");
      } catch {
        // Already closed.
      }
      done();
    }
  }
}
