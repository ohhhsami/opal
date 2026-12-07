// What `pnpm app --standalone` puts in the app (plan/53-mac-app.md): Opal's code as one archive, without the plan,
// tests or dev scripts, and the manifest: which build it is and the Node and pnpm majors it needs. Node, pnpm and
// git are not fixed here: the first run takes the newest of each (latest.js).
import { execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { majorsOf } from "./setup.js";

/** Files the app leaves out: the owner reads these, Opal never does. */
const DROP = [
  /^plan\//, /^scripts\//, /^\.claude\//, /(^|\/)test\//, /\.test\.tsx?$/, /^(AGENTS|CLAUDE|README)\.md$/, /^Opal\.command$/,
  /^tsconfig\.tsbuildinfo$/, /(^|\/)\.env(\.|$)/, /(^|\/)\.dev\.vars/, /^apps\/web\/(?!package\.json$)/, /^apps\/desktop\/(?!package\.json$)/,
];

/** The files of `root` git knows of (committed or not, ignored ones left out), less DROP, plus the built page. */
export function files(root) {
  const listed = execFileSync("git", ["ls-files", "-z", "--cached", "--others", "--exclude-standard"], { cwd: root, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 })
    .split("\0").filter((f) => f && !DROP.some((r) => r.test(f)) && existsSync(join(root, f)));
  const dist = existsSync(join(root, "apps", "web", "dist")) ? execFileSync("find", ["apps/web/dist", "-type", "f"], { cwd: root, encoding: "utf8" }).split("\n").filter(Boolean) : [];
  return [...new Set([...listed, ...dist, ...(existsSync(join(root, "release.json")) ? ["release.json"] : [])])];
}

/** Opal's code as `opal.tar.gz` in `out`, marked as the copy in use: ~/Eggs, ~/.egg and port 4317 on the new Mac. */
export function archive(root, out) {
  if (!existsSync(join(root, "apps", "web", "dist", "index.html"))) execFileSync("pnpm", ["build"], { cwd: root, stdio: "inherit" });
  const stage = mkdtempSync(join(tmpdir(), "opal-code-"));
  for (const f of files(root)) { mkdirSync(join(stage, dirname(f)), { recursive: true }); cpSync(join(root, f), join(stage, f)); }
  writeFileSync(join(stage, ".egg-in-use"), "");
  const file = join(out, "opal.tar.gz");
  execFileSync("/usr/bin/tar", ["-czf", file, "-C", stage, "."], { env: { ...process.env, COPYFILE_DISABLE: "1" } });
  rmSync(stage, { recursive: true, force: true });
  return file;
}

/** Which build this is: the release's tag, or the commit and the hour. A new one replaces the code on the next start. */
export function buildOf(root) {
  try { return JSON.parse(readFileSync(join(root, "release.json"), "utf8")).tag; } catch { /* staging */ }
  const sha = execFileSync("git", ["rev-parse", "--short", "HEAD"], { cwd: root, encoding: "utf8" }).trim();
  return `staging-${sha}-${new Date().toISOString().replace(/[-:]/g, "").slice(0, 13)}`;
}

/** Which build the app carries, and the majors its first run fetches the newest of. */
export function manifest(root) {
  return { build: buildOf(root), majors: majorsOf(root) };
}
