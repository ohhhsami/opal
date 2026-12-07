// What Opal needs on a Mac, checked before it starts and fetched when missing (plan/53-mac-app.md). Two callers: the
// standalone Opal.app, which carries Opal's code and always runs its own Node and pnpm; and a folder of Opal
// (Opal.command, or the app on the owner's Mac), which uses the Mac's own when they are new enough. git and Chrome
// are fetched only when the Mac has none. What is fetched is the newest at the time (latest.js).
import { spawn } from "node:child_process";
import { accessSync, constants, createWriteStream, existsSync, readFileSync } from "node:fs";
import { mkdir, rename, rm, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { download, run, unpack } from "./fetch.js";
import { inUse, KINDS, latest, prune, take } from "./latest.js";

/** How much of the bar each piece is: roughly how long it takes on a home connection. */
export const WEIGHTS = { code: 3, node: 12, pnpm: 2, git: 8, chrome: 20, packages: 45, page: 10 };
export const NAMES = { code: "Opal", node: "Node", pnpm: "pnpm", git: "git", chrome: "Google Chrome", packages: "Opal's packages", page: "Opal's page" };
const CHROME_DMG = "https://dl.google.com/chrome/mac/universal/stable/GGRO/googlechrome.dmg";
const GOOGLE_TEAM = "EQHXZ8M8AV";
const CHROME_APP = "Google Chrome.app";
const CHROME_PLACES = ["/Applications", join(homedir(), "Applications")];
export const BARE_PATH = "/usr/bin:/bin:/usr/sbin:/sbin";

/** The Node and pnpm majors a folder of Opal asks for: `engines.node` and `packageManager`. */
export function majorsOf(root) {
  const p = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
  return { node: Number(/(\d+)/.exec(p.engines?.node ?? "26")[1]), pnpm: Number(/pnpm@(\d+)/.exec(p.packageManager ?? "pnpm@10")[1]) };
}

/** The first `name` on `path`, outside Opal's own runtime. */
function onPath(path, name, rt) {
  for (const dir of path.split(":")) if (dir && !dir.startsWith(rt) && existsSync(join(dir, name))) return join(dir, name);
  return null;
}

const major = async (bin, args, path) => {
  try {
    const { stdout } = await run(bin, args, { env: { ...process.env, PATH: path, COREPACK_ENABLE_DOWNLOAD_PROMPT: "0" }, timeout: 15000 });
    return Number(stdout.trim().split(".")[0]);
  } catch { return 0; }
};

/** git the Mac has: Homebrew's or another on the login PATH, or Apple's once its developer tools are in. */
export async function systemGit(path) {
  for (const dir of path.split(":")) {
    if (!dir || !existsSync(join(dir, "git"))) continue;
    if (dir !== "/usr/bin") return true;
    // Apple's git without the developer tools only asks to install them, in a window of its own.
    try { await run("/usr/bin/xcode-select", ["-p"]); return true; } catch { return false; }
  }
  return false;
}

/** Where a missing Chrome goes: /Applications when this user may write there, as most can, else their own. */
function chromeHome() {
  try { accessSync("/Applications", constants.W_OK); return "/Applications"; } catch { return CHROME_PLACES[1]; }
}

const read = (f) => { try { return readFileSync(f, "utf8"); } catch { return null; } };

/** The packages differ from the lockfile: pnpm keeps a copy of the one it last installed. */
export const packagesStale = (root) => read(join(root, "node_modules", ".pnpm", "lock.yaml")) !== read(join(root, "pnpm-lock.yaml"));

/**
 * What is missing. o: root (Opal's folder), rt (where fetched tools go), path (the login PATH), majors; app (the app's
 * own code: archive, build, store) for the standalone app; for tests bare (the Mac's own git and Chrome not counted)
 * and chromeDir.
 */
export async function needed(o) {
  const own = inUse(o.rt);
  const has = (k) => !!own[k] && existsSync(join(o.rt, k));
  const node = o.app ? null : onPath(o.path, "node", o.rt);
  const nodeOk = !!node && (await major(node, ["-p", "process.versions.node"], o.path)) >= o.majors.node;
  const pnpm = o.app ? null : onPath(o.path, "pnpm", o.rt);
  const pnpmOk = !!pnpm && (await major(pnpm, ["--version"], o.path)) === o.majors.pnpm;
  const ownGit = !!o.bare || !(await systemGit(o.path));
  const chromeDir = o.chromeDir ?? chromeHome();
  const chromes = o.bare ? [chromeDir] : [...CHROME_PLACES, chromeDir];
  const code = !!o.app && read(join(o.root, ".opal-build"))?.trim() !== o.app.build;
  return {
    ownNode: !nodeOk, ownPnpm: !pnpmOk, ownGit, chromeDir,
    node: nodeOk ? node : join(o.rt, "node", "bin", "node"),
    pnpm: pnpmOk ? [pnpm] : [nodeOk ? node : join(o.rt, "node", "bin", "node"), join(o.rt, "pnpm", "bin", "pnpm.cjs")],
    steps: {
      code, node: !nodeOk && !has("node"), pnpm: !pnpmOk && !has("pnpm"), git: ownGit && !has("git"),
      chrome: !chromes.some((p) => existsSync(join(p, CHROME_APP))), packages: code || packagesStale(o.root),
      page: !o.app && !existsSync(join(o.root, "apps", "web", "dist", "index.html")),
    },
  };
}

/** The names of what `needed` found missing. */
export const missing = (n) => Object.keys(n.steps).filter((k) => n.steps[k]).map((k) => NAMES[k]);

/** What Opal runs with: Opal's own Node, pnpm and git first where it uses them, then the user's PATH, and Chrome where it was put. */
export function envFor(o, n) {
  const env = { PATH: [n.ownNode && join(o.rt, "node", "bin"), n.ownPnpm && join(o.rt, "bin"), n.ownGit && join(o.rt, "git", "bin"), o.path].filter(Boolean).join(":") };
  if (n.ownGit) Object.assign(env, { GIT_EXEC_PATH: join(o.rt, "git", "libexec", "git-core"), GIT_TEMPLATE_DIR: join(o.rt, "git", "share", "git-core", "templates") });
  if (!CHROME_PLACES.includes(n.chromeDir)) env.EGG_LOGINS_CHROME = join(n.chromeDir, CHROME_APP, "Contents", "MacOS", "Google Chrome");
  return env;
}

/** The code the app carries, in place of the last copy. Its packages stay, so an update installs only what changed. */
async function placeCode(o, onPart) {
  const next = `${o.root}.next`, old = `${o.root}.old`;
  await unpack(o.app.archive, next);
  onPart(0.7);
  if (existsSync(join(o.root, "node_modules"))) await rename(join(o.root, "node_modules"), join(next, "node_modules"));
  await rm(old, { recursive: true, force: true });
  if (existsSync(o.root)) await rename(o.root, old);
  await rename(next, o.root);
  await rm(old, { recursive: true, force: true });
  onPart(1);
}

/** How many packages the lockfile names, for the bar. */
export function countPackages(lockfile) {
  const lines = readFileSync(lockfile, "utf8").split("\n");
  const start = lines.indexOf("packages:");
  let n = 0;
  for (let i = start + 1; start >= 0 && i < lines.length && !/^\S/.test(lines[i]); i++) if (/^ {2}\S.*:$/.test(lines[i])) n++;
  return Math.max(1, n);
}

/** Reads pnpm's ndjson for the bar: a package counts once fetched (or found in the store), and again once placed. */
export function pnpmProgress(total) {
  let got = 0, placed = 0, error = "";
  return {
    line(text) {
      let e;
      try { e = JSON.parse(text); } catch { return null; }
      if (e.name === "pnpm:progress" && (e.status === "fetched" || e.status === "found_in_store")) got++;
      else if (e.name === "pnpm:progress" && e.status === "imported") placed++;
      else if (e.level === "error") error = e.message ?? e.err?.message ?? error;
      return Math.min(0.97, (0.7 * got + 0.27 * placed) / total);
    },
    get error() { return error; },
  };
}

/** Runs pnpm in Opal's folder. `onLine` gets each line it prints; a failure carries `why()` when it has one. */
function pnpmRun(o, n, env, args, log, onLine = () => {}, why = () => "") {
  const [cmd, ...pre] = n.pnpm;
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, [...pre, ...args], { cwd: o.root, env: { ...process.env, ...env, CI: "1" }, stdio: ["ignore", "pipe", "pipe"] });
    let rest = "";
    child.stdout.on("data", (chunk) => {
      log.write(chunk);
      const lines = (rest + chunk).split("\n");
      rest = lines.pop();
      for (const l of lines) onLine(l);
    });
    child.stderr.pipe(log, { end: false });
    child.on("error", reject);
    child.on("exit", (code) => (code === 0 ? resolve() : reject(new Error(why() || `pnpm ${args[0]} stopped (${code})`))));
  });
}

function install(o, n, env, onPart, log) {
  const read = pnpmProgress(countPackages(join(o.root, "pnpm-lock.yaml")));
  const args = ["install", "--frozen-lockfile", "--reporter=ndjson", "--config.confirm-modules-purge=false", "--config.manage-package-manager-versions=false"];
  // The app is Electron already: its 250 MB stay unfetched. A folder keeps it, for `pnpm app`.
  const extra = o.app ? { ELECTRON_SKIP_BINARY_DOWNLOAD: "1" } : {};
  return pnpmRun(o, n, { ...env, ...extra }, o.app ? [...args, `--store-dir=${o.app.store}`] : args, log, (l) => { const f = read.line(l); if (f !== null) onPart(f); }, () => read.error);
}

/** The page, built as `pnpm build` does. The bar creeps, as the build says nothing of how far it is. */
async function buildPage(o, n, env, onPart, log) {
  let f = 0;
  const tick = setInterval(() => onPart((f += (0.95 - f) * 0.06)), 1000);
  try { await pnpmRun(o, n, env, ["--filter", "@egg/web", "build"], log); } finally { clearInterval(tick); }
  onPart(1);
}

/** Google's own Chrome, checked by its signature before it is copied in. */
async function installChrome(o, dest, onPart, log) {
  const tmp = join(o.rt, "downloads");
  await mkdir(tmp, { recursive: true });
  const dmg = join(tmp, "googlechrome.dmg"), mount = join(tmp, "chrome-mount");
  await download(CHROME_DMG, dmg, null, (f) => onPart(f * 0.75), o.get);
  await mkdir(mount, { recursive: true });
  await run("/usr/bin/hdiutil", ["attach", dmg, "-nobrowse", "-readonly", "-noautoopen", "-mountpoint", mount]);
  try {
    const app = join(mount, CHROME_APP);
    // Every file checked against Google's signature (--strict also refuses a Finder attribute Google's dmg carries).
    await run("/usr/bin/codesign", ["--verify", "--deep", app]);
    const { stderr } = await run("/usr/bin/codesign", ["-dv", app]);
    if (!stderr.includes(`TeamIdentifier=${GOOGLE_TEAM}`)) throw new Error("Chrome's download is not signed by Google");
    onPart(0.85);
    const part = join(dest, ".opal-chrome");
    await rm(part, { recursive: true, force: true });
    await mkdir(part, { recursive: true });
    await run("/usr/bin/ditto", [app, join(part, CHROME_APP)]);
    await rename(join(part, CHROME_APP), join(dest, CHROME_APP));
    await rm(part, { recursive: true, force: true });
  } finally {
    await run("/usr/bin/hdiutil", ["detach", mount, "-force"]).catch((e) => log.write(`chrome: ${e.message}\n`));
    await rm(dmg, { force: true });
  }
  onPart(1);
}

/** Never rejects: a failure is handed back, so pieces that run side by side all finish before one is reported. */
const settle = (p) => p.then(() => null, (e) => e);

/**
 * Fetches what `needed` found missing, each the newest there is. `report` gets 0 to 1 for the whole. Chrome is the
 * one piece Opal runs without (it is for sign-ins to sites and for making files), so a failure there is logged and
 * passed over. `o.prune` (only while nothing runs from `rt`) removes versions no longer in use. Returns the env.
 */
export async function prepare(o, n, report = () => {}) {
  const { steps } = n;
  const log = o.log ?? createWriteStream("/dev/null");
  const names = Object.keys(steps).filter((k) => steps[k]);
  const total = names.reduce((s, k) => s + WEIGHTS[k], 0) || 1;
  const parts = Object.fromEntries(names.map((k) => [k, 0]));
  const part = (k) => (f) => { parts[k] = Math.max(parts[k], f); report(names.reduce((s, x) => s + WEIGHTS[x] * parts[x], 0) / total); };
  const env = envFor(o, n);
  const kinds = KINDS.filter((k) => steps[k]);
  const news = kinds.length ? await latest(kinds, o) : {};
  const piece = (k) => steps[k] && settle(take(o.rt, k, news[k], part(k), o.get));
  const later = [
    piece("git"),
    steps.chrome && installChrome(o, n.chromeDir, part("chrome"), log).catch((e) => { log.write(`chrome: ${e.message}\n`); part("chrome")(1); }),
  ];
  const failed = (await Promise.all([steps.code && settle(placeCode(o, part("code"))), piece("node"), piece("pnpm")])).find(Boolean);
  const built = async () => {
    if (steps.packages) await install(o, n, env, part("packages"), log);
    if (steps.page) await buildPage(o, n, env, part("page"), log);
  };
  const e = failed || (await settle(built()));
  const after = (await Promise.all(later)).find(Boolean);
  if (e || after) throw e || after;
  if (o.app && steps.code) await writeFile(join(o.root, ".opal-build"), `${o.app.build}\n`);
  if (o.prune) await prune(o.rt);
  await rm(join(o.rt, "downloads"), { recursive: true, force: true });
  report(1);
  return env;
}
