// The gate: the one way in for the definition. A run works in its own worktree; the daemon confines, validates,
// classifies, commits and merges. The hatchling does none of it. The gate fails closed and has no bypass flag.
import { checkFiles, type CheckError } from "@egg/checker";
import { type Hatchling, newId, type Proposal } from "@egg/schema";
import { existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import type { Db } from "../data/db.ts";
import type { Stream } from "../stream.ts";
import { structureAsks, structureRefused, structureWaived } from "../hatchlings/approvals.ts";
import { destructiveReasons, outsideScope } from "./classify.ts";
import { readTree } from "./files.ts";
import { itemTitles } from "./items.ts";
import { commitMessage, type Git, type Trailers } from "./git.ts";
import { saveInterruptedTree } from "./interrupted-tree.ts";
import { mergeEgg } from "./merge-egg.ts";
import type { DefinitionStore } from "./store.ts";

/** `wins`: the owner chose this run's change over what moved under it, so a conflict resolves in its favour. */
export type LandInfo = { hatchling: Hatchling; request: string; subject: string; growthPath?: string; approved?: boolean; wins?: boolean; requestedChange?: (diff: string) => Promise<boolean> };
export type GateResult =
  | { status: "nothing" }
  | { status: "merged"; commit: string; files: string[] }
  | { status: "rejected"; errors: CheckError[] }
  | { status: "held"; proposal: Proposal; reasons: string[] }
  | { status: "conflict"; proposal: Proposal };

const crashed = (e: unknown): CheckError[] => [{ code: "VALIDATION_FAILED", file: "", path: "/", rule: "gate-failed", message: `The gate could not validate this change, so it is rejected: ${(e as Error).message}` }];

export class Gate {
  /** Inside a stopped rebase: when egg.json is the only file that clashed and its contents merge, the rebase goes on. */
  private async mergeEggClash(tree: string): Promise<boolean> {
    const clashed = (await this.git.raw(["diff", "--name-only", "--diff-filter=U"], tree).catch(() => "")).split("\n").filter(Boolean);
    if (clashed.length !== 1 || clashed[0] !== "egg.json") return false;
    const stage = (n: number) => this.git.raw(["show", `:${n}:egg.json`], tree);
    try {
      const merged = mergeEgg(await stage(1), await stage(2), await stage(3));
      if (!merged) return false;
      writeFileSync(join(tree, "egg.json"), merged);
      await this.git.raw(["add", "egg.json"], tree);
      await this.git.raw(["-c", "core.editor=true", "rebase", "--continue"], tree);
      return true;
    } catch { return false; }
  }

  private runsDir: string;
  private git: Git;
  private store: DefinitionStore;
  private db: Db;
  private stream: Stream;

  constructor(eggDir: string, git: Git, store: DefinitionStore, db: Db, stream: Stream) {
    this.runsDir = join(eggDir, "runs"); this.git = git; this.store = store; this.db = db; this.stream = stream;
  }

  private trees = new Map<string, string>();
  tree(runId: string): string { return this.trees.get(runId) ?? join(this.runsDir, runId, "tree"); }
  private branch(runId: string): string { return `run/${runId}`; }

  /**
   * Creates the run's branch from main in a worktree. With a slot (a hatchling id) the worktree's folder is reused
   * from run to run, so an agent session tied to that folder can be resumed. Only one run uses a slot at a time.
   * `from`: a run stopped by new words whose work was kept. The new branch starts from it, so nothing it wrote is lost.
   */
  async open(runId: string, slot?: string, from?: string): Promise<string> {
    await this.store.flush();
    mkdirSync(join(this.runsDir, runId), { recursive: true });
    const base = from && await this.git.run(["rev-parse", "-q", "--verify", `refs/heads/${this.branch(from)}`]).then(() => this.branch(from), () => "") || "main";
    const drop = (queued: boolean) => base === "main" ? undefined : (queued ? this.git.run(["branch", "-q", "-D", base]) : this.git.raw(["branch", "-q", "-D", base])).catch(() => undefined);
    if (!slot) {
      const tree = this.tree(runId);
      if (!existsSync(tree)) await this.git.run(["worktree", "add", "-q", "-b", this.branch(runId), tree, base]);
      await drop(true);
      return tree;
    }
    const tree = join(this.runsDir, "trees", slot);
    await this.git.exclusive(async () => {
      // A tree is only one while git knows it: after the egg's folder was moved or restored its pointer leads
      // nowhere, and a lock left by a stopped agent would refuse every run after.
      const whole = existsSync(join(tree, ".git")) && await this.git.raw(["rev-parse", "--is-inside-work-tree"], tree).then((out) => out.trim() === "true", () => false);
      if (whole) await this.git.raw(["rev-parse", "--git-path", "index.lock"], tree).then((lock) => rmSync(resolve(tree, lock.trim()), { force: true }), () => undefined);
      if (!whole) {
        rmSync(tree, { recursive: true, force: true });
        await this.git.raw(["worktree", "prune"]);
        await this.git.raw(["worktree", "add", "-q", "--detach", tree, "main"]);
      }
      if (whole) await saveInterruptedTree(this.git, tree, (await this.git.raw(["rev-parse", "--abbrev-ref", "HEAD"], tree)).trim());
      await this.git.raw(["reset", "-q", "--hard"], tree);
      await this.git.raw(["clean", "-fdq"], tree);
      await this.git.raw(["checkout", "-q", "-B", this.branch(runId), base], tree);
      await drop(false);
    });
    this.trees.set(runId, tree);
    return tree;
  }

  private async changed(runId: string): Promise<{ base: string; files: string[] }> {
    const base = (await this.git.raw(["merge-base", "main", this.branch(runId)])).trim();
    const files = (await this.git.raw(["diff", "--name-only", base, this.branch(runId)])).split("\n").filter(Boolean);
    return { base, files };
  }

  /** What `egg.check` returns mid-run: the same confinement and validation the run will face at the end. */
  async check(runId: string, hatchling: Hatchling): Promise<CheckError[]> {
    try {
      const tree = this.tree(runId);
      const status = (await this.git.run(["status", "--porcelain", "-uall"], tree)).split("\n").filter(Boolean).map((l) => l.slice(3).replace(/^"|"$/g, "").split(" -> ").pop()!);
      const committed = (await this.git.exclusive(() => this.changed(runId))).files;
      const outside = outsideScope([...new Set([...status, ...committed])], hatchling);
      const confined: CheckError[] = outside.map((file) => ({ code: "VALIDATION_FAILED", file, path: "/", rule: "confined", message: `This file is outside your scope. Remove the change` }));
      return [...confined, ...checkFiles(readTree(tree), { author: "hatchling", sourceRead:hatchling.scope.read, base: this.store.current, items: itemTitles(this.db, this.store.current) }).errors];
    } catch (e) { return crashed(e); }
  }

  /** Confine, validate, classify, commit and merge. One commit on main per run. */
  async land(runId: string, info: LandInfo): Promise<GateResult> {
    const tree = this.tree(runId);
    const branch = this.branch(runId);
    await this.store.flush();
    return this.git.exclusive(async (): Promise<GateResult> => {
      try {
        await this.git.raw(["add", "-A"], tree);
        if (await this.git.dirty(tree)) await this.git.raw(["commit", "-q", "-m", `run ${runId}`], tree);
        let { base, files } = await this.changed(runId);
        if (!files.length) return { status: "nothing" };

        const outside = outsideScope(files, info.hatchling);
        if (outside.length) return { status: "rejected", errors: outside.map((file) => ({ code: "VALIDATION_FAILED", file, path: "/", rule: "confined", message: `${info.hatchling.id} may not change this file. Remove the change` })) };

        // If main moved under the run, try one rebase. A real conflict is never resolved silently: it goes to the
        // owner, and once they choose this run, its side wins each clash. One that still cannot apply is rejected.
        const main = (await this.git.raw(["rev-parse", "main"])).trim();
        if (base !== main) {
          try { await this.git.raw(["rebase", "-q", ...(info.wins ? ["-X", "theirs"] : []), "main"], tree); }
          catch {
            // Runs side by side that each add a module both touch egg.json's list. That is no real clash.
            if (!(await this.mergeEggClash(tree))) {
              await this.git.raw(["rebase", "--abort"], tree).catch(() => undefined);
              if (info.wins) return { status: "rejected", errors: [{ code: "VALIDATION_FAILED", file: files[0] ?? "", path: "/", rule: "conflict", message: "This change no longer fits. Ask for it again" }] };
              return { status: "conflict", proposal: this.propose(info, runId, "conflict", `Two changes touched ${files.slice(0, 2).join(" and ")}`, { run: runId, branch, files, request: info.request, subject: info.subject }) };
            }
          }
          ({ base, files } = await this.changed(runId));
        }

        const { definition, errors } = checkFiles(readTree(tree), { author: "hatchling", sourceRead:info.hatchling.scope.read, base: this.store.current, items: itemTitles(this.db, this.store.current) });
        if (errors.length) return { status: "rejected", errors };

        const removing = destructiveReasons(this.store.current, definition, files);
        if (!info.approved && structureRefused(info.hatchling, removing)) return { status: "rejected", errors: [{ code: "VALIDATION_FAILED", file: files[0] ?? "", path: "/", rule: "access", message: "Your access says never for removing or retyping structure. Tell the user" }] };
        const reasons = info.approved ? [] : structureWaived(info.hatchling, removing);
        let requested = false;
        if (reasons.length && info.requestedChange && files.every(f => /^(collections|pages|views)\/[\w-]+\.json$/.test(f))) {
          const diff = await this.git.raw(["diff", "--no-ext-diff", base, branch, "--", ...files]);
          requested = await info.requestedChange(diff);
        }
        if (reasons.length && !requested) return { status: "held", reasons, proposal: this.propose(info, runId, "definition", info.subject, { run: runId, branch, files, reasons, asks: structureAsks(reasons), request: info.request, subject: info.subject }) };

        const commit = await this.merge(branch, info, runId);
        return { status: "merged", commit, files };
      } catch (e) {
        await this.git.raw(["merge", "--abort"]).catch(() => undefined);
        await this.git.raw(["reset", "-q", "--hard", "HEAD"]).catch(() => undefined);
        return { status: "rejected", errors: crashed(e) };
      }
    }).then(async (result) => {
      if (result.status === "merged") await this.announce(result.commit, info, runId);
      if (result.status === "held" || result.status === "conflict") this.stream.emit({ type: "proposal", proposal: result.proposal });
      return result;
    });
  }

  private async merge(branch: string, info: LandInfo, runId: string): Promise<string> {
    await this.git.raw(["merge", "-q", "--squash", branch]);
    const trailers: Trailers = { Hatchling: info.hatchling.id, Run: runId, Request: info.request, "Growth-Path": info.growthPath, "Data-Seq": this.store.dataSeq() };
    await this.git.raw(["commit", "-q", "-m", commitMessage(info.subject, trailers)]);
    // Validation after every merge: the merged tree is what goes live.
    const after = checkFiles(readTree(this.store.dir), { author: "user",base:this.store.current });
    if (after.errors.length) {
      await this.git.raw(["reset", "-q", "--hard", "HEAD~1"]);
      throw new Error(`the merged definition was invalid: ${after.errors[0]!.message}`);
    }
    return (await this.git.raw(["rev-parse", "HEAD"])).trim();
  }

  private async announce(commit: string, info: LandInfo, runId: string): Promise<void> {
    this.db.run("INSERT OR REPLACE INTO timeline (id, at, kind, actor, summary, reason, run, commit_id) VALUES (?, ?, 'definition', ?, ?, ?, ?, ?)",
      `t_c${commit.slice(0, 12)}`, new Date().toISOString(), info.hatchling.id, info.subject, info.request, runId, commit);
    await this.store.reload(info.subject);
  }

  private propose(info: LandInfo, runId: string, kind: Proposal["kind"], title: string, payload: unknown): Proposal {
    const proposal: Proposal = { id: newId("pr"), at: new Date().toISOString(), hatchling: info.hatchling.id, run: runId, kind, title, why: info.request, payload, status: "waiting" };
    this.db.run("INSERT INTO proposals (id, at, status, json) VALUES (?, ?, 'waiting', ?)", proposal.id, proposal.at, JSON.stringify(proposal));
    return proposal;
  }

  /**
   * The user approved a held change: merge it now. Accepting a conflict means this run's change wins. A proposal
   * that no longer fits comes back as rejected, never as a new proposal.
   */
  async acceptHeld(proposal: Proposal, hatchling: Hatchling): Promise<GateResult> {
    const p = proposal.payload as { run: string; subject?: string; request?: string };
    if (!existsSync(this.tree(p.run))) {
      mkdirSync(join(this.runsDir, p.run), { recursive: true });
      await this.git.run(["worktree", "add", "-q", this.tree(p.run), this.branch(p.run)]);
    }
    const result = await this.land(p.run, { hatchling, request: p.request ?? proposal.why, subject: p.subject ?? proposal.title, approved: true, wins: proposal.kind === "conflict" });
    await this.close(p.run, result.status !== "merged" && result.status !== "nothing");
    return result;
  }

  /** Ends a run's use of its tree. The branch is kept when the change is held or failed, for the user or for inspection. */
  /**
   * A run stopped by new words that do not cancel it: what it wrote is committed on its branch, for the run that takes
   * its place to go on from. True when it wrote anything.
   */
  async keep(runId: string): Promise<boolean> {
    const tree = this.tree(runId);
    return this.git.exclusive(async () => {
      await this.git.raw(["add", "-A"], tree);
      if (await this.git.dirty(tree)) await this.git.raw(["commit", "-q", "-m", `run ${runId} (stopped)`], tree);
      return (await this.changed(runId)).files.length > 0;
    });
  }

  async close(runId: string, keepBranch = false): Promise<void> {
    const slot = this.trees.get(runId);
    if (slot) {
      await this.git.run(["checkout", "-q", "--detach"], slot).catch(() => undefined);
      this.trees.delete(runId);
    } else {
      const tree = this.tree(runId);
      await this.git.run(["worktree", "remove", "--force", tree]).catch(() => undefined);
      rmSync(tree, { recursive: true, force: true });
      await this.git.run(["worktree", "prune"]).catch(() => undefined);
    }
    if (!keepBranch) await this.git.run(["branch", "-q", "-D", this.branch(runId)]).catch(() => undefined);
  }

  /**
   * Undo of a definition change is a revert, made as a new commit. History is never rewritten. Redo is the same
   * thing once more: a revert of the commit that undid it.
   */
  async revert(commit: string, actor = "user", redo = false): Promise<string> {
    await this.store.flush();
    const blocked = redo ? "Later changes are in the way. Undo those first" : "Later changes build on this one. Undo those first";
    const done = await this.git.exclusive(async () => {
      const subject = (await this.git.raw(["log", "-1", "--format=%s", commit])).trim();
      const back = async () => { await this.git.raw(["revert", "--abort"]).catch(() => undefined); await this.git.raw(["reset", "-q", "--hard", "HEAD"]); throw new Error(blocked); };
      try { await this.git.raw(["revert", "--no-commit", commit]); } catch { await back(); }
      const { errors } = checkFiles(readTree(this.store.dir), { author: "user",base:this.store.current });
      if (errors.length) await back();
      await this.git.raw(["commit", "-q", "-m", commitMessage(redo ? `Redo: ${subject.replace(/^Undo: /, "")}` : `Undo: ${subject}`, { Actor: actor, Reverts: commit, "Data-Seq": this.store.dataSeq() })]);
      return (await this.git.raw(["rev-parse", "HEAD"])).trim();
    });
    if (redo) this.db.run("UPDATE timeline SET undone = 0, undo_commit = NULL WHERE undo_commit = ?", commit);
    else this.db.run("UPDATE timeline SET undone = 1, undo_commit = ? WHERE commit_id = ?", done, commit);
    await this.store.reload(redo ? "Redo" : "Undo");
    return done;
  }
}
