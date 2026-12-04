// The live definition: loaded from the main tree, changed by the user directly and by hatchlings through the gate.
import { checkFiles, type CheckError, formatErrors } from "@egg/checker";
import { type Definition, emptyDefinition, loadDefinition } from "@egg/schema";
import type { Db } from "../data/db.ts";
import { indexDefinition } from "../data/search.ts";
import { itemTitles } from "./items.ts";
import type { Stream } from "../stream.ts";
import { readTree, writeFiles } from "./files.ts";
import { commitMessage, type Git } from "./git.ts";

export class DefinitionError extends Error {
  errors: CheckError[];
  constructor(errors: CheckError[]) { super(formatErrors(errors, 8)); this.errors = errors; }
}

export type FileChange = { path: string; content: string | null };
const IDLE_MS = 30_000;

export class DefinitionStore {
  current: Definition = emptyDefinition();
  files: Record<string, string> = {};
  commit: string | null = null;
  problems: CheckError[] = [];
  private pending: string[] = [];
  private timer: NodeJS.Timeout | null = null;
  /** Instant undo for the user's own edits comes from memory, not from git. */
  private undoStack: FileChange[][] = [];
  private redoStack: FileChange[][] = [];
  readonly dir: string;
  private git: Git;
  private db: Db;
  private stream: Stream;

  constructor(dir: string, git: Git, db: Db, stream: Stream) { this.dir = dir; this.git = git; this.db = db; this.stream = stream; }

  async reload(reason: string, announce = true): Promise<void> {
    this.files = readTree(this.dir);
    const { definition, issues } = loadDefinition(this.files);
    this.current = definition;
    this.problems = issues;
    this.commit = await this.git.head();
    indexDefinition(this.db, definition, this.dir);
    if (announce) this.stream.emit({ type: "definition", commit: this.commit, reason });
  }

  /** The user edits the same format a hatchling writes. Their change goes straight to the main tree. */
  async userEdit(changes: FileChange[], reason: string, actor = "user", afterWrite?: () => void): Promise<void> {
    const next = { ...this.files };
    for (const c of changes) { if (c.content === null) delete next[c.path]; else next[c.path] = c.content; }
    const { errors } = checkFiles(next, { author: actor === "user" ? "user" : "hatchling", base: this.current, items: actor === "user" ? undefined : itemTitles(this.db, this.current) });
    if (errors.length) throw new DefinitionError(errors);
    this.undoStack.push(changes.map((c) => ({ path: c.path, content: this.files[c.path] ?? null })));
    if (this.undoStack.length > 100) this.undoStack.shift();
    this.redoStack = [];
    writeFiles(this.dir, changes);
    this.pending.push(reason);
    afterWrite?.();
    await this.reload(reason);
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => void this.flush().catch(() => undefined), IDLE_MS);
    this.timer.unref();
  }

  async undoLastEdit(): Promise<boolean> {
    const previous = this.undoStack.pop();
    if (!previous) return false;
    this.redoStack.push(previous.map((c) => ({ path: c.path, content: this.files[c.path] ?? null })));
    writeFiles(this.dir, previous);
    this.pending.push("Undo");
    await this.reload("Undo");
    return true;
  }

  async redoLastEdit(): Promise<boolean> {
    const next = this.redoStack.pop();
    if (!next) return false;
    this.undoStack.push(next.map((c) => ({ path: c.path, content: this.files[c.path] ?? null })));
    writeFiles(this.dir, next);
    this.pending.push("Redo");
    await this.reload("Redo");
    return true;
  }

  /** One commit per burst of user edits: after 30 idle seconds, on leaving the page, or before a run merges. */
  async flush(): Promise<string | null> {
    if (this.timer) { clearTimeout(this.timer); this.timer = null; }
    const reasons = [...new Set(this.pending)];
    this.pending = [];
    const subject = reasons.length === 0 ? "Edit" : reasons.length === 1 ? reasons[0]! : `${reasons[0]} and ${reasons.length - 1} more`;
    const commit = await this.git.commitAll(commitMessage(subject, { Actor: "user", "Data-Seq": this.dataSeq() }));
    if (commit) {
      this.commit = commit;
      this.db.run("INSERT OR REPLACE INTO timeline (id, at, kind, actor, summary, commit_id) VALUES (?, ?, 'definition', 'user', ?, ?)", `t_c${commit.slice(0, 12)}`, new Date().toISOString(), subject, commit);
    }
    return commit;
  }

  dataSeq(): number { return this.db.get<{ s: number | null }>("SELECT MAX(seq) AS s FROM journal")?.s ?? 0; }
}
