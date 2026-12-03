// `.make/` in a run's folder: where a hatchling writes the scripts, drafts and test frames of a file it is making.
// Git never sees it (it is in the repository's own exclude list) and the check skips it, so making a file never
// trips the gate. A run's worktree goes when the run ends, and its `.make/` with it.
import { execFileSync } from "node:child_process";
import { appendFileSync, existsSync, mkdirSync, readFileSync } from "node:fs";
import { dirname, isAbsolute, join } from "node:path";

export const SCRATCH = ".make";

export function prepareScratch(cwd: string): string {
  const dir = join(cwd, SCRATCH);
  mkdirSync(dir, { recursive: true });
  try {
    const common = execFileSync("git", ["rev-parse", "--git-common-dir"], { cwd, stdio: ["ignore", "pipe", "ignore"], env: { ...process.env, GIT_CEILING_DIRECTORIES: dirname(cwd) } }).toString().trim();
    const exclude = join(isAbsolute(common) ? common : join(cwd, common), "info", "exclude");
    const had = existsSync(exclude) ? readFileSync(exclude, "utf8") : "";
    if (!had.split("\n").includes(`${SCRATCH}/`)) {
      mkdirSync(join(exclude, ".."), { recursive: true });
      appendFileSync(exclude, `${had && !had.endsWith("\n") ? "\n" : ""}${SCRATCH}/\n`);
    }
  } catch { /* not a repository: a scratch run's folder, which nothing checks. Git looks no higher than it for one. */ }
  return dir;
}
