// One egg: its folder, database, definition repo and event stream, opened together.
import { randomUUID } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { DataCtx } from "./data/context.ts";
import { Db } from "./data/db.ts";
import { ensureIndex } from "./data/search-index.ts";
import { Gate } from "./definition/gate.ts";
import { commitMessage, Git } from "./definition/git.ts";
import { seedFiles } from "./definition/seed.ts";
import { DefinitionStore } from "./definition/store.ts";
import { writeFiles } from "./definition/files.ts";
import { Stream } from "./stream.ts";

export class Egg {
  readonly dir: string;
  readonly id: string;
  readonly db: Db;
  readonly stream: Stream;
  readonly git: Git;
  readonly store: DefinitionStore;
  readonly gate: Gate;
  readonly data: DataCtx;

  private constructor(dir: string) {
    this.dir = dir;
    for (const sub of ["definition", "data", "files", "runs"]) mkdirSync(join(dir, sub), { recursive: true });
    this.db = new Db(join(dir, "data", "egg.sqlite"));
    this.id = this.db.transaction(() => {
      const saved = this.db.meta("workspace-id");
      if (saved) return saved;
      const id = randomUUID();
      this.db.setMeta("workspace-id", id);
      return id;
    });
    this.stream = new Stream(this.db);
    this.git = new Git(join(dir, "definition"));
    this.store = new DefinitionStore(join(dir, "definition"), this.git, this.db, this.stream);
    this.gate = new Gate(dir, this.git, this.store, this.db, this.stream);
    this.data = { db: this.db, stream: this.stream, definition: () => this.store.current, commit: () => this.store.commit };
  }

  get name(): string { return this.store.current.egg.name; }
  get definition() { return this.store.current; }

  /** Creates the folder and its repo. There is no "connect" or "init" step for the user. */
  static async create(dir: string, name: string): Promise<Egg> {
    const egg = new Egg(dir);
    await egg.git.init();
    writeFiles(egg.store.dir, Object.entries(seedFiles(name)).map(([path, content]) => ({ path, content })));
    writeFileSync(join(dir, ".gitignore"), "*\n"); // data, attachments, run logs and worktrees are never tracked
    await egg.git.commitAll(commitMessage("Create the workspace", { Actor: "egg" }));
    await egg.store.reload("Create the workspace", false);
    ensureIndex(egg.db, egg.store.current, egg.dir);
    return egg;
  }

  static async open(dir: string): Promise<Egg> {
    const egg = new Egg(dir);
    await egg.git.init();
    await egg.git.run(["worktree", "prune"]).catch(() => undefined);
    // Nothing is ever left uncommitted: a stray change on the main tree becomes a recovery commit first.
    await egg.git.commitAll(commitMessage("Recover uncommitted changes", { Actor: "egg" }));
    await egg.store.reload("Open", false);
    // An egg from before search read inside pages, designs and files is indexed again, once.
    ensureIndex(egg.db, egg.store.current, egg.dir);
    return egg;
  }

  async close(): Promise<void> {
    await this.store.flush().catch(() => undefined);
    this.db.close();
  }
}
