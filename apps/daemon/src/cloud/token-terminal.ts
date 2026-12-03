// Anthropic's own `claude setup-token`, shown to the owner in a terminal in Settings. It is the command Claude
// Code provides for unattended use: the owner approves in their browser and it prints a one-year token for their
// subscription. Egg runs the unmodified program that ships with it and only carries the screen and the keys.
// It does not read the token: the owner sees it and chooses to keep it in Settings, as with any key.
import { chmodSync } from "node:fs";
import type { IncomingMessage, Server } from "node:http";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import type { Duplex } from "node:stream";
import type { IPty } from "node-pty";
import { WebSocketServer } from "ws";

const PATH = /^\/api\/claude-token\/terminal\/?$/;
export const TERMINAL_PATH = PATH;
const LIMIT_MS = 15 * 60_000;
const require = createRequire(import.meta.url);
const size = (value: unknown, low: number, high: number, otherwise: number): number => {
  const n = value === null || value === undefined || value === "" ? NaN : Math.floor(Number(value));
  return Number.isFinite(n) ? Math.min(high, Math.max(low, n)) : otherwise;
};

/** The Claude Code program that ships inside Egg's own folder, for this kind of computer. Null if there is none. */
export function bundledClaude(): string | null {
  try {
    const sdk = require.resolve("@anthropic-ai/claude-agent-sdk");
    return createRequire(sdk).resolve(`@anthropic-ai/claude-agent-sdk-${process.platform}-${process.arch}/claude`);
  } catch {
    return null;
  }
}

/**
 * Starts a program on a pseudo-terminal, which one with a drawn interface needs. Null where this computer
 * has no way to make one.
 */
export function onTerminal(command: string[], cols: number, rows: number, env: NodeJS.ProcessEnv = process.env): IPty | null {
  try {
    // The helper that starts programs ships without its permission to run when scripts are not run at install.
    try { chmodSync(join(dirname(require.resolve("node-pty/package.json")), "prebuilds", `${process.platform}-${process.arch}`, "spawn-helper"), 0o755); } catch { /* built from source, or not this layout */ }
    const pty = require("node-pty") as typeof import("node-pty");
    return pty.spawn(command[0]!, command.slice(1), { name: "xterm-256color", cols, rows, env: env as Record<string, string> });
  } catch {
    return null;
  }
}

const refuse = (socket: Duplex, status: number): void => {
  if (!socket.destroyed) socket.end(`HTTP/1.1 ${status} Refused\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`);
};

/** The same rule as every other request: only this machine, and only as itself. */
const fromHere = (req: IncomingMessage): boolean => {
  const host = (req.headers.host ?? "").split(":")[0];
  const origin = req.headers.origin;
  return ["localhost", "127.0.0.1", "[::1]"].includes(host!) && (!origin || /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin));
};

/**
 * Serves one fixed program on a terminal at `path`: the page's keys go to the program, its screen comes back.
 * The command is fixed here; the page cannot choose it. One at a time. Speaks as the cloud terminal does:
 * {"type":"ready"}, bytes, then {"type":"exit","code"}; the page sends bytes for keys and
 * {"type":"resize","cols","rows"}. `without` names what the program is started without. Returns a function that
 * ends whatever is running.
 */
export function attachTerminal(server: Server, path: RegExp, command: (url: URL) => string[] | null, o: { without?: string[]; after?: () => void } = {}): () => void {
  const pages = new WebSocketServer({ noServer: true });
  let running: IPty | null = null;
  const stop = (): void => { try { running?.kill("SIGHUP"); } catch { /* already gone */ } running = null; };
  server.on("upgrade", (req, socket, head) => {
    let url: URL;
    try { url = new URL(req.url ?? "/", "http://x"); } catch { socket.destroy(); return; }
    if (!path.test(url.pathname)) return;
    if (!fromHere(req)) return refuse(socket, 403);
    pages.handleUpgrade(req, socket, head, (page) => {
      page.on("error", () => undefined);
      const say = (frame: object): void => { if (page.readyState === page.OPEN) page.send(JSON.stringify(frame), { binary: false }); };
      const env: NodeJS.ProcessEnv = { ...process.env };
      for (const name of o.without ?? []) delete env[name];
      stop();
      const base = command(url);
      const program = base && onTerminal(base, size(url.searchParams.get("cols"), 40, 400, 100), size(url.searchParams.get("rows"), 10, 100, 24), env);
      if (!program) { say({ type: "error", text: "This is not available on this computer." }); page.close(1011); return; }
      running = program;
      let over = false;
      const limit = setTimeout(() => program.kill("SIGHUP"), LIMIT_MS);
      say({ type: "ready" });
      program.onData((text) => { if (page.readyState === page.OPEN) page.send(Buffer.from(text, "utf8"), { binary: true }); });
      program.onExit(({ exitCode }) => { over = true; clearTimeout(limit); if (running === program) running = null; o.after?.(); say({ type: "exit", code: exitCode }); page.close(1000); });
      page.on("message", (data, binary) => {
        if (over) return;
        if (binary) return program.write((data as Buffer).toString("utf8"));
        try {
          const frame = JSON.parse(data.toString()) as { type?: string; cols?: unknown; rows?: unknown };
          if (frame.type === "resize") program.resize(size(frame.cols, 40, 400, 100), size(frame.rows, 10, 100, 24));
        } catch { /* not ours */ }
      });
      const end = (): void => { clearTimeout(limit); if (!over) { try { program.kill("SIGHUP"); } catch { /* already gone */ } } };
      page.on("close", end);
      page.on("error", end);
    });
  });
  return () => { stop(); for (const page of pages.clients) page.terminate(); pages.close(); };
}

/**
 * Serves `/api/claude-token/terminal`: Anthropic's own `claude setup-token`. A key or token already in the
 * environment would only make the program warn. It makes a new token either way.
 */
export const attachTokenTerminal = (server: Server, command: () => string[] | null = () => { const bin = bundledClaude(); return bin ? [bin, "setup-token"] : null; }): (() => void) =>
  attachTerminal(server, PATH, command, { without: ["ANTHROPIC_API_KEY", "CLAUDE_CODE_OAUTH_TOKEN"] });
