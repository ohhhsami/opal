// A slot is normally left detached. After a crash its branch can still have uncommitted files.
import { realpathSync } from "node:fs";
import { dirname, join } from "node:path";
import type { Db } from "../data/db.ts";
import type { Git } from "./git.ts";

/** Called under the git queue, before the slot is reused. A failed save leaves the files in place. */
export async function saveInterruptedTree(git: Git, tree: string, branch: string): Promise<void> {
  if (!branch.startsWith("run/")) return;
  await git.raw(["add", "-A"], tree);
  if (await git.dirty(tree)) await git.raw(["commit", "-q", "-m", `Preserve interrupted ${branch}`], tree);
  await git.raw(["checkout", "-q", "--detach"], tree);
}

/** A second restart can happen before the replacement opens its branch. Find the most recent surviving draft. */
export async function interruptedBase(db: Db, git: Git, dir: string, run: string): Promise<string | undefined> {
  return git.exclusive(async () => {
    const slots = join(realpathSync(dir), "runs", "trees");
    const worktrees = (await git.raw(["worktree", "list", "--porcelain", "-z"])).split("\0\0").map((row) => row.split("\0"));
    const seen = new Set<string>();
    let id: string | undefined = run;
    while (id && !seen.has(id)) {
      seen.add(id);
      if (db.get("SELECT 1 FROM timeline WHERE kind = 'definition' AND run = ? AND commit_id IS NOT NULL", id)) return;
      const branch = `run/${id}`;
      const entry = worktrees.find((fields) => fields.includes(`branch refs/heads/${branch}`));
      const tree = entry?.find((f) => f.startsWith("worktree "))?.slice(9);
      if (tree && dirname(tree) === slots) await saveInterruptedTree(git, tree, branch);
      const ref = await git.raw(["rev-parse", "-q", "--verify", `refs/heads/${branch}`]).catch(() => "");
      if (ref) return (await git.raw(["diff", "--name-only", `main...${branch}`])).trim() ? id : undefined;
      id = db.get<{ resumed_from: string }>("SELECT resumed_from FROM runs WHERE id = ?", id)?.resumed_from;
    }
    return undefined;
  });
}
