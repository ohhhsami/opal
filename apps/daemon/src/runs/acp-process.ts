// A connected adapter. One turn at a time owns its client callbacks and process group.
import {
  client, methods, ndJsonStream, PROTOCOL_VERSION, RequestError,
  type ClientRequestHandlersByMethod, type InitializeResponse, type SessionNotification,
} from "@agentclientprotocol/sdk";
import { spawn } from "node:child_process";
import { Readable, Writable } from "node:stream";

const { session, fs, terminal } = methods.client;
type Requests = typeof session.requestPermission | typeof fs.readTextFile | typeof fs.writeTextFile | typeof terminal[keyof typeof terminal];
export type TurnHandlers = Pick<ClientRequestHandlersByMethod, Requests> & { update(params: SessionNotification): void; accepts(id: string): boolean };
const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

export class AcpProcess {
  readonly connection;
  readonly hello: Promise<InitializeResponse>;
  readonly gone: Promise<never>;
  private readonly child;
  handlers?: TurnHandlers;

  constructor(command: string, args: string[], cwd: string, env: NodeJS.ProcessEnv, writes: boolean, who: string) {
    const child = this.child = spawn(command, args, { cwd, env, stdio: ["pipe", "pipe", "pipe"], detached: true });
    let stderr = "";
    // A process that could not be started at all has no pipes: it is told of below, as one that could not start.
    child.stderr?.on("data", (d: Buffer) => { stderr = (stderr + d.toString()).slice(-600); });
    child.stdin?.on("error", () => {});
    this.gone = new Promise((_, reject) => {
      const fail = (why: string) => reject(new Error(`${who} ${why}${stderr.trim() ? `: ${stderr.trim()}` : ""}`));
      child.once("error", (e) => fail(`could not start (${e.message})`));
      child.once("exit", (code, signal) => setTimeout(() => fail(`stopped (${signal ?? code})`), 100));
    });
    void this.gone.catch(() => {});
    const active = (id: string) => {
      if (!this.handlers?.accepts(id)) throw new RequestError(-32602, "No active turn for this session.");
      return this.handlers;
    };
    const app = client({ name: "egg" })
      .onNotification(session.update, ({ params }) => this.handlers?.update(params))
      .onRequest(session.requestPermission, c => active(c.params.sessionId)[session.requestPermission](c))
      .onRequest(fs.readTextFile, c => active(c.params.sessionId)[fs.readTextFile](c))
      .onRequest(fs.writeTextFile, c => active(c.params.sessionId)[fs.writeTextFile](c))
      .onRequest(terminal.create, c => active(c.params.sessionId)[terminal.create](c))
      .onRequest(terminal.output, c => active(c.params.sessionId)[terminal.output](c))
      .onRequest(terminal.waitForExit, c => active(c.params.sessionId)[terminal.waitForExit](c))
      .onRequest(terminal.kill, c => active(c.params.sessionId)[terminal.kill](c))
      .onRequest(terminal.release, c => active(c.params.sessionId)[terminal.release](c));
    this.connection = app.connect(ndJsonStream(Writable.toWeb(child.stdin) as WritableStream<Uint8Array>, Readable.toWeb(child.stdout) as unknown as ReadableStream<Uint8Array>));
    this.hello = this.connection.agent.request(methods.agent.initialize, {
      protocolVersion: PROTOCOL_VERSION, clientCapabilities: { fs: { readTextFile: true, writeTextFile: writes }, terminal: true },
      clientInfo: { name: "egg", title: "Opal", version: "0.1.0" },
    });
  }

  get alive(): boolean {
    return this.child.exitCode === null && this.child.signalCode === null && !this.connection.signal.aborted;
  }

  async close(graceful = true): Promise<void> {
    this.handlers = undefined;
    const exited = this.gone.catch(() => {});
    const signalGroup = (signal: NodeJS.Signals | 0) => {
      try { return !!this.child.pid && process.kill(-this.child.pid, signal); } catch { return false; }
    };
    if (graceful) { this.child.stdin.end(); await Promise.race([exited, sleep(1500)]); }
    signalGroup("SIGTERM");
    for (let i = 0; i < 20 && signalGroup(0); i++) await sleep(50);
    if (signalGroup(0)) signalGroup("SIGKILL");
    await Promise.race([exited, sleep(1000)]);
    this.connection.close();
  }
}

const CHAT_IDLE_MS = 2 * 60 * 60 * 1000;

/** Only one idle adapter per egg. Concurrent turns always take separate processes. */
export class IdleAdapter {
  private idle?: { key: string; adapter: AcpProcess; timer: NodeJS.Timeout };
  private closed = false;

  take(key: string): AcpProcess | undefined {
    const idle = this.idle;
    if (!idle || idle.key !== key) return;
    clearTimeout(idle.timer);
    this.idle = undefined;
    if (idle.adapter.alive) return idle.adapter;
    void idle.adapter.close(false).catch(() => undefined);
  }

  put(key: string, adapter: AcpProcess): boolean {
    if (this.closed || !adapter.alive) return false;
    void this.clear().catch(() => undefined);
    const timer = setTimeout(() => void this.clear().catch(() => undefined), CHAT_IDLE_MS).unref();
    this.idle = { key, adapter, timer };
    return true;
  }

  private async clear(): Promise<void> {
    const idle = this.idle;
    if (!idle) return;
    this.idle = undefined;
    clearTimeout(idle.timer);
    await idle.adapter.close();
  }

  async close(): Promise<void> { this.closed = true; await this.clear(); }
}
