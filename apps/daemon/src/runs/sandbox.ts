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
    this.stdin.pipe(child.stdin!);
    child.stdout!.pipe(this.stdout);
    child.on("exit", (code, signal) => { this.exitCode = code; this.signalCode = signal; this.emit("exit", code, signal); });
    child.on("error", (e) => this.emit("error", e));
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

/** `anyHost`: the hatchling may read the whole web, so a host off the list is let through rather than refused. */
async function startSandbox(cwd: string, network: string[], anyHost: boolean): Promise<Wrap> {
  const { SandboxManager } = await import("@anthropic-ai/sandbox-runtime");
  const home = homedir();
  await SandboxManager.initialize({
    network: { allowedDomains: [...MODEL_HOSTS, ...network], deniedDomains: [] },
    filesystem: {
      denyRead: [join(home, ".ssh"), join(home, ".aws"), join(home, ".gnupg"), join(home, ".config", "gh"), join(home, ".egg")],
      allowWrite: [cwd, tmpdir(), "/tmp", "/private/tmp", join(home, ".claude"), join(home, ".claude.json"), join(home, "Library", "Caches")],
      denyWrite: [],
    },
  } as never, anyHost ? async () => true : undefined);
  const wrap: Wrap = (command) => SandboxManager.wrapWithSandbox(command);
  // Probe once: a sandbox that cannot run anything must not take the run down with it.
  const probe = await wrap("true");
  await new Promise<void>((resolve, reject) => {
    const c = spawn(probe, { shell: true, stdio: "ignore" });
    c.on("exit", (code) => (code === 0 ? resolve() : reject(new Error(`probe exited ${code}`))));
    c.on("error", reject);
  });
  return wrap;
}

export async function prepareSpawner(cwd: string, network: string[], sandbox: boolean, onNote: (note: string) => void, anyHost = false): Promise<{ spawn: (o: SpawnRequest) => Pending; sandboxed: boolean }> {
  let wrap: Wrap | null = null;
  if (sandbox) {
    try { wrap = await startSandbox(cwd, network, anyHost); }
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
  return { spawn: start, sandboxed: wrap !== null };
}
