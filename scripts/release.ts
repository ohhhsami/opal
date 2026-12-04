// Releases this staging copy to the copy in use.
//   pnpm release             test, build, commit what changed, tag it, and move the copy in use to that tag
//   pnpm release -m "why"    the same, with your own words on the commit
//   pnpm release --list      the releases so far, newest first
//   pnpm release --back      move the copy in use back one release
//   pnpm release --to <tag>  move the copy in use to any release
// Staging is where Egg's code changes. The copy in use is a second folder, a clone of this one, that only ever
// changes here. Every release is a tagged commit, so any of them can be gone back to.
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, join, resolve } from "node:path";

const ROOT = resolve(import.meta.dirname, "..");
const MARK = ".egg-in-use";
const target = resolve(process.env.EGG_IN_USE ?? join(ROOT, "..", `${basename(ROOT)} IN USE`));
const args = process.argv.slice(2);
const flag = (name: string) => args.includes(name);
const value = (name: string) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : undefined; };

const run = (command: string, a: string[], cwd = ROOT) => execFileSync(command, a, { cwd, stdio: "inherit", env: { ...process.env, CI: "true" } });
const read = (command: string, a: string[], cwd = ROOT) => execFileSync(command, a, { cwd, encoding: "utf8" }).trim();
const stop = (why: string): never => { console.error(`Not released: ${why}`); process.exit(1); };

if (existsSync(join(ROOT, MARK))) stop("this folder is the copy in use. Release from the staging folder.");
if (!existsSync(join(ROOT, ".git"))) stop("the staging folder is not a git repository.");
if (target === ROOT || target.startsWith(ROOT + "/")) stop("the copy in use cannot be inside the staging folder.");
// A release replaces the target's code, so the target must be new, empty, or already a copy in use.
if (existsSync(target) && readdirSync(target).length > 0 && !existsSync(join(target, MARK))) stop(`${target} exists and is not a copy of Opal in use.`);

const releases = () => read("git", ["tag", "--list", "release-*", "--sort=-creatordate"]).split("\n").filter(Boolean);
const current = (): string | null => { try { return (JSON.parse(readFileSync(join(target, "release.json"), "utf8")) as { tag?: string }).tag ?? null; } catch { return null; } };

/** Moves the copy in use to a release, whichever way that is in time. */
function apply(tag: string, tested: boolean): void {
  mkdirSync(target, { recursive: true });
  if (!existsSync(join(target, ".git"))) run("git", ["init", "-q", "-b", "main"], target);
  run("git", ["remote", read("git", ["remote"], target).split("\n").includes("origin") ? "set-url" : "add", "origin", ROOT], target);
  run("git", ["fetch", "-q", "--tags", "--force", "origin"], target);
  // The copy in use is never edited, so there is nothing of its own to keep: it becomes exactly the release.
  run("git", ["reset", "-q", "--hard", tag], target);
  writeFileSync(join(target, MARK), "This folder is the copy of Opal in use. It works on the real workspaces. It changes only by `pnpm release` from the staging folder.\n");
  run("pnpm", ["install", "--frozen-lockfile"], target);
  run("pnpm", ["build"], target);
  writeFileSync(join(target, "release.json"), JSON.stringify({ tag, commit: read("git", ["rev-parse", "--short", tag]), at: new Date().toISOString(), from: ROOT, tested }, null, 2) + "\n");
  console.log(`\nThe copy in use is now ${tag}: ${target}`);
  console.log("If Opal is running there, it starts itself again on this release once no helper is working.");
}

if (flag("--list")) {
  const now = current();
  for (const tag of releases()) console.log(`${tag === now ? "*" : " "} ${tag}  ${read("git", ["log", "-1", "--format=%s", tag])}`);
  process.exit(0);
}

if (flag("--back") || flag("--to")) {
  const all = releases();
  const now = current();
  const tag = flag("--to") ? value("--to") : all[all.indexOf(now ?? "") + 1];
  if (!tag || !all.includes(tag)) stop(flag("--to") ? `there is no release called ${tag}. See pnpm release --list.` : "there is no earlier release to go back to.");
  apply(tag!, false);
  process.exit(0);
}

const tested = !flag("--no-test");
if (tested) run("pnpm", ["test"]);
run("pnpm", ["build"]);
const pad = (n: number) => String(n).padStart(2, "0");
const d = new Date();
const stamp = `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`;
if (read("git", ["status", "--porcelain"])) {
  run("git", ["add", "-A"]);
  run("git", ["commit", "-q", "-m", value("-m") ?? `Release ${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`]);
}
const tag = `release-${stamp}`;
run("git", ["tag", tag]);
apply(tag, tested);
