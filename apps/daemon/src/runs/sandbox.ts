// An operating-system sandbox around the agent process: writes limited to the working folder and a temporary
// folder, private folders unreadable, network limited to an allow list. If it cannot start, the run continues
// without it and says so: the permission callback and the gate still hold.
import { type ChildProcess, spawn } from "node:child_process";
import { EventEmitter } from "node:events";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { PassThrough } from "node:stream";

export const MODEL_HOSTS = ["api.anthropic.com", "*.anthropic.com", "claude.ai", "*.claude.ai", "*.claude.com"];

export type SpawnRequest = { command: string; args: string[]; cwd?: string; env: Record<string, string | undefined>; signal: AbortSignal };

const quote = (s: string) => `'${s.replace(/'/g, `'\\''`)}'`;

/** A process that is still being started. The SDK needs one synchronously; wrapping a command in the sandbox is not. */
class Pending extends EventEmitter {
  stdin = new PassThrough();
  stdout = new PassThrough();
  killed = false;
  exitCode: number | null = null;
  signalCode: NodeJS.Signals | null = null;
  private child: ChildProcess | null = null;

  attach(child: ChildProcess): void {
    this.child = child;
    child.on("error", (e) => this.emit("error", e));
    // A process that could not be started at all has no pipes: its error, just above, says so.
    if (!child.stdin || !child.stdout) return;
    this.stdin.pipe(child.stdin!);
    child.stdout!.pipe(this.stdout);
    // A child that ends with input still to come (a session it cannot resume) breaks the pipe. "exit" tells of
    // that; the broken pipe must not take the daemon down. What is written after it goes nowhere.
    child.stdin!.on("error", () => { this.stdin.unpipe(child.stdin!); this.stdin.resume(); });
    child.stdout!.on("error", () => undefined);
    child.on("exit", (code, signal) => { this.exitCode = code; this.signalCode = signal; this.emit("exit", code, signal); });
    if (this.killed) this.kill("SIGTERM");
  }

  /** Signals the whole process group, so stopping a run stops everything it started. */
  kill(signal: NodeJS.Signals): boolean {
    this.killed = true;
    try { if (this.child?.pid) process.kill(-this.child.pid, signal); } catch { /* already gone */ }
    return true;
  }
}

type Wrap = (command: string) => Promise<string>;

/** What one run may reach. `anyHost`: the hatchling may read the whole web, so a host off the list is let through. */
type Reach = { network: string[]; anyHost: boolean };
const live = new Set<Reach>();
let ready: Promise<typeof import("@anthropic-ai/sandbox-runtime").SandboxManager> | null = null;

const matches = (host: string, pattern: string) => pattern.startsWith("*.") ? host.endsWith(pattern.slice(1)) || host === pattern.slice(2) : host === pattern;

const fsRules = (cwd: string) => {
  const home = homedir();
  return {
    denyRead: [join(home, ".ssh"), join(home, ".aws"), join(home, ".gnupg"), join(home, ".config", "gh"), join(home, ".egg")],
    allowWrite: [cwd, tmpdir(), "/tmp", "/private/tmp", join(home, ".claude"), join(home, ".claude.json"), join(home, "Library", "Caches")],
    denyWrite: [],
  };
};

/**
 * Starts the sandbox once. Its network proxy is shared: a host past the model's is let through while some run in
 * flight may reach it. Writes are set per command, so a run writes only its own folder, whichever run came first.
 */
function sandbox(): NonNullable<typeof ready> {
  ready ??= (async () => {
    const { SandboxManager } = await import("@anthropic-ai/sandbox-runtime");
    const ask = async ({ host }: { host: string }) => [...live].some((r) => r.anyHost || r.network.some((p) => matches(host, p)));
    await SandboxManager.initialize({ network: { allowedDomains: MODEL_HOSTS, deniedDomains: [] }, filesystem: fsRules(tmpdir()) } as never, ask);
    return SandboxManager;
  })().catch((e) => { ready = null; throw e; });
  return ready;
}

async function startSandbox(cwd: string, reach: Reach): Promise<Wrap> {
  const manager = await sandbox();
  const wrap: Wrap = (command) => manager.wrapWithSandbox(command, undefined, { filesystem: fsRules(cwd) } as never);
  live.add(reach);
  // Probe once: a sandbox that cannot run anything must not take the run down with it.
  try {
    const probe = await wrap("true");
    await new Promise<void>((resolve, reject) => {
      const c = spawn(probe, { shell: true, stdio: "ignore" });
      c.on("exit", (code) => (code === 0 ? resolve() : reject(new Error(`probe exited ${code}`))));
      c.on("error", reject);
    });
  } catch (e) { live.delete(reach); throw e; }
  return wrap;
}

/** `release` ends the run's claim on the network once its agent is done. */
export async function prepareSpawner(cwd: string, network: string[], sandboxed: boolean, onNote: (note: string) => void, anyHost = false): Promise<{ spawn: (o: SpawnRequest) => Pending; sandboxed: boolean; release: () => void }> {
  let wrap: Wrap | null = null;
  const reach: Reach = { network, anyHost };
  if (sandboxed) {
    try { wrap = await startSandbox(cwd, reach); }
    catch (e) { onNote(`running without the sandbox: ${(e as Error).message.slice(0, 160)}`); }
  }
  const start = (o: SpawnRequest): Pending => {
    const pending = new Pending();
    const options = { cwd: o.cwd, env: o.env as NodeJS.ProcessEnv, stdio: ["pipe", "pipe", "inherit"] as ["pipe", "pipe", "inherit"], detached: true };
    const launch = async () => {
      if (!wrap) return spawn(o.command, o.args, options);
      return spawn(await wrap([o.command, ...o.args].map(quote).join(" ")), { ...options, shell: true });
    };
    launch().then((child) => pending.attach(child), (e) => pending.emit("error", e));
    o.signal.addEventListener("abort", () => pending.kill("SIGTERM"), { once: true });
    return pending;
  };
  return { spawn: start, sandboxed: wrap !== null, release: () => live.delete(reach) };
}
