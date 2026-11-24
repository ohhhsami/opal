// Releases this staging copy to the copy in use: `pnpm release`.
// Staging is where Egg's code changes. The copy in use is a second folder that only ever changes here, in one
// step, after the tests pass. It is the one that works on the real eggs.
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, writeFileSync } from "node:fs";
import { basename, join, resolve } from "node:path";

const ROOT = resolve(import.meta.dirname, "..");
const MARK = ".egg-in-use";
const target = resolve(process.env.EGG_IN_USE ?? join(ROOT, "..", `${basename(ROOT)} IN USE`));
const skipTests = process.argv.includes("--no-test");
const run = (command: string, args: string[], cwd = ROOT) => execFileSync(command, args, { cwd, stdio: "inherit", env: { ...process.env, CI: "true" } });
const stop = (why: string): never => { console.error(`Not released: ${why}`); process.exit(1); };

if (existsSync(join(ROOT, MARK))) stop("this folder is the copy in use. Release from the staging folder.");
if (target === ROOT || target.startsWith(ROOT + "/")) stop("the copy in use cannot be inside the staging folder.");
// Releasing replaces the target's code, so the target must be new, empty, or already a copy in use.
if (existsSync(target) && readdirSync(target).length > 0 && !existsSync(join(target, MARK))) stop(`${target} exists and is not a copy of Egg in use.`);

if (!skipTests) run("pnpm", ["test"]);
run("pnpm", ["build"]);

mkdirSync(target, { recursive: true });
// Everything but what each copy owns for itself. `dist` goes too, so the copy in use never has to build.
const keep = ["node_modules", ".staging", ".git", ".claude", ".wrangler", ".DS_Store", "*.log", MARK, "release.json"];
run("rsync", ["-a", "--delete", ...keep.flatMap((k) => ["--exclude", k]), `${ROOT}/`, `${target}/`]);
writeFileSync(join(target, MARK), "This folder is the copy of Egg in use. It works on the real eggs. It changes only by `pnpm release` from the staging folder.\n");
run("pnpm", ["install", "--frozen-lockfile"], target);
writeFileSync(join(target, "release.json"), JSON.stringify({ at: new Date().toISOString(), from: ROOT, tested: !skipTests }, null, 2) + "\n");

console.log(`\nReleased to ${target}`);
console.log("If Egg is running there, stop it and start it again to pick this up.");
