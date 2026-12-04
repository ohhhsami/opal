// Git is automatic and invisible. One daemon owns every git operation for an egg and runs them through one queue.
import { execFile } from "node:child_process";
import { existsSync, readdirSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";

export class GitError extends Error {
  stderr: string;
  constructor(args: string[], stderr: string) { super(`git ${args[0]} failed: ${stderr.trim().split("\n").slice(-3).join(" ")}`); this.stderr = stderr; }
}

const IDENTITY = ["-c", "user.name=Opal", "-c", "user.email=egg@localhost", "-c", "commit.gpgsign=false", "-c", "core.hooksPath=/dev/null", "-c", "advice.detachedHead=false"];

export class Git {
  private queue: Promise<unknown> = Promise.resolve();
  readonly dir: string;
  constructor(dir: string) { this.dir = dir; }

  /** Raw call, not queued. Use `run` unless already inside `exclusive`. */
  raw(args: string[], cwd = this.dir): Promise<string> {
    return new Promise((resolve, reject) => {
      // Git looks no higher than the egg for a repository: one that is missing or broken here is an error, never
      // a reason to commit to, or reset, whatever repository the egg's folder happens to sit inside.
      const ceiling = [dirname(this.dir), dirname(cwd)].join(":");
      execFile("git", [...IDENTITY, ...args], { cwd, maxBuffer: 64 * 1024 * 1024, env: { ...process.env, GIT_TERMINAL_PROMPT: "0", GIT_EDITOR: "true", GIT_CEILING_DIRECTORIES: ceiling } },
        (err, stdout, stderr) => (err ? reject(new GitError(args, stderr || String(err))) : resolve(stdout)));
    });
  }

  /** Runs a sequence of git calls with nothing else interleaved. */
  exclusive<T>(fn: () => Promise<T>): Promise<T> {
    const next = this.queue.then(fn, fn);
    this.queue = next.catch(() => undefined);
    return next;
  }

  run(args: string[], cwd?: string): Promise<string> { return this.exclusive(() => this.raw(args, cwd)); }

  async init(): Promise<void> {
    if (!existsSync(join(this.dir, ".git"))) await this.run(["init", "-q", "-b", "main"]);
    this.clearLocks();
  }

  /** Stale lock files from a crash are cleared on startup. */
  clearLocks(): void {
    const gitDir = join(this.dir, ".git");
    for (const name of ["index.lock", "HEAD.lock"]) rmSync(join(gitDir, name), { force: true });
    const trees = join(gitDir, "worktrees");
    if (existsSync(trees)) for (const t of readdirSync(trees)) rmSync(join(trees, t, "index.lock"), { force: true });
  }

  async head(cwd?: string): Promise<string | null> {
    try { return (await this.raw(["rev-parse", "HEAD"], cwd)).trim(); } catch { return null; }
  }

  async dirty(cwd?: string): Promise<boolean> { return (await this.raw(["status", "--porcelain"], cwd)).trim().length > 0; }

  /** Commits everything in a tree. Returns the new commit, or null when there was nothing to commit. */
  async commitAll(message: string, cwd?: string): Promise<string | null> {
    return this.exclusive(async () => {
      await this.raw(["add", "-A"], cwd);
      if (!(await this.dirty(cwd))) return null;
      await this.raw(["commit", "-q", "-m", message], cwd);
      return this.head(cwd);
    });
  }
}

export type Trailers = { Hatchling?: string; Run?: string; Request?: string; "Growth-Path"?: string; "Data-Seq"?: number | string; Actor?: string; Reverts?: string };

export function commitMessage(subject: string, trailers: Trailers): string {
  const lines = Object.entries(trailers).filter(([, v]) => v !== undefined && v !== "" && v !== null).map(([k, v]) => `${k}: ${String(v).replace(/\s+/g, " ").slice(0, 200)}`);
  return `${subject.replace(/\s+/g, " ").slice(0, 72)}\n\n${lines.join("\n")}\n`;
}
