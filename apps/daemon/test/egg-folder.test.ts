// What an egg's folder can hold after it was moved, restored or cut off mid-write must not stop the egg.
import { existsSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { App } from "../src/app.ts";
import { readTree } from "../src/definition/files.ts";
import { Git } from "../src/definition/git.ts";
import { Egg } from "../src/egg.ts";
import { prepareScratch } from "../src/make/scratch.ts";
import { newEgg } from "./fixture.ts";

it("keeps the workspace ID on reopen and gives a same-name workspace its own ID", async () => {
  const original = await newEgg();
  const { dir, id, name } = original;
  await original.close();
  const reopened = await Egg.open(dir);
  const fresh = await newEgg();
  try {
    expect(reopened.id).toBe(id);
    expect(fresh.name).toBe(name);
    expect(fresh.id).not.toBe(id);
  } finally {
    await Promise.all([reopened.close(), fresh.close()]);
  }
});

describe("a hatchling's working folder", () => {
  it("is made again when git no longer knows it, as after the egg's folder was moved", async () => {
    const egg = await newEgg();
    try {
      const tree = await egg.gate.open("run_1", "h_first");
      await egg.gate.close("run_1");
      // The folder and its pointer are still there; what the pointer leads to is gone.
      rmSync(join(egg.store.dir, ".git", "worktrees"), { recursive: true, force: true });
      expect(existsSync(join(tree, ".git"))).toBe(true);
      expect(await egg.gate.open("run_2", "h_first")).toBe(tree);
      expect((await egg.git.raw(["rev-parse", "--is-inside-work-tree"], tree)).trim()).toBe("true");
      await egg.gate.close("run_2");
    } finally { await egg.close(); }
  });

  it("opens past a lock a stopped agent left in it", async () => {
    const egg = await newEgg();
    try {
      const tree = await egg.gate.open("run_1", "h_first");
      await egg.gate.close("run_1");
      const lock = resolve(tree, (await egg.git.raw(["rev-parse", "--git-path", "index.lock"], tree)).trim());
      writeFileSync(lock, "");
      await expect(egg.gate.open("run_2", "h_first")).resolves.toBe(tree);
      await egg.gate.close("run_2");
    } finally { await egg.close(); }
  });
});

describe("git, for an egg", () => {
  it("never reaches a repository above the egg's folder", async () => {
    // An egg's folder inside another repository, as a staging egg is inside Egg's own.
    const outer = mkdtempSync(join(tmpdir(), "egg-outer-"));
    await new Git(outer).raw(["init", "-q", "-b", "main"]);
    const definition = join(outer, "Eggs", "Test", "definition");
    mkdirSync(definition, { recursive: true });
    // No repository of its own yet: asking is an error, not an answer from the one above.
    await expect(new Git(definition).raw(["rev-parse", "--git-dir"])).rejects.toThrow();
    // Nor with what is left of one that was cut off as it was made.
    mkdirSync(join(definition, ".git"));
    writeFileSync(join(definition, "egg.json"), "{}");
    await expect(new Git(definition).raw(["rev-parse", "--git-dir"])).rejects.toThrow();
    await expect(new Git(definition).commitAll("Recover uncommitted changes")).rejects.toThrow();
    expect((await new Git(outer).raw(["status", "--porcelain"])).trim()).not.toBe("");
    expect(await new Git(outer).head()).toBeNull();
    const scratch = join(outer, "Eggs", "Test", "runs", "scratch", "h_first");
    mkdirSync(scratch, { recursive: true });
    prepareScratch(scratch);
    expect(existsSync(join(outer, ".git", "info", "exclude")) ? (await import("node:fs")).readFileSync(join(outer, ".git", "info", "exclude"), "utf8") : "").not.toContain(".make/");
  });
});

describe("reading the definition", () => {
  it("leaves out a link that leads nowhere", () => {
    const dir = mkdtempSync(join(tmpdir(), "egg-tree-"));
    mkdirSync(join(dir, "pages"));
    writeFileSync(join(dir, "pages", "p_home.json"), "{}");
    symlinkSync(join(dir, "nowhere.json"), join(dir, "pages", "p_gone.json"));
    expect(Object.keys(readTree(dir))).toEqual(["pages/p_home.json"]);
  });
});

describe("an egg that cannot be opened", () => {
  it("is said, and the daemon is up to say it", async () => {
    const app = Object.assign(new App(), { boot: async () => { throw new Error("git add failed: fatal: Unable to create index.lock\nmore"); } });
    await app.wake();
    expect(app.trouble).toBe("git add failed: fatal: Unable to create index.lock");
    expect(await app.status()).toMatchObject({ egg: null, trouble: "git add failed: fatal: Unable to create index.lock" });
    Object.assign(app, { boot: async () => undefined });
    await app.wake();
    expect(app.trouble).toBeNull();
  });
});
