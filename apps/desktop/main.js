// The Mac app: Opal's own Chromium, so HTML-in-Canvas, WebGPU, the camera and the microphone are always there.
// It runs the daemon of one Opal folder (the copy in use once packaged, see package.js) and opens one window on it.
// Closing the window keeps Opal running, as Mac apps do; Quit stops the daemon it started.
import { app, BrowserWindow, dialog, session, shell } from "electron";
import { execFileSync, spawn } from "node:child_process";
import { createWriteStream, existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
// Packaged, the folder is written into the app; run from source, it is this checkout. EGG_ROOT overrides both.
const baked = (() => { try { return JSON.parse(readFileSync(join(here, "opal.json"), "utf8")).root; } catch { return null; } })();
const root = process.env.EGG_ROOT ?? baked ?? join(here, "..", "..");
const PORT = process.env.EGG_PORT ?? (existsSync(join(root, ".egg-in-use")) ? "4317" : "4318");
const origin = `http://127.0.0.1:${PORT}`;

let daemon = null;
let win = null;
let quitting = false;

if (!app.requestSingleInstanceLock()) app.quit();

/** A Mac app opened from Finder gets a bare PATH. The login shell's is the one that finds node, pnpm and the agents. */
function loginPath() {
  try {
    const out = execFileSync(process.env.SHELL || "/bin/zsh", ["-ilc", 'printf "\\n__OPAL_PATH__%s" "$PATH"'], { encoding: "utf8", timeout: 15000, stdio: ["ignore", "pipe", "ignore"] });
    return out.split("__OPAL_PATH__").pop().trim() || process.env.PATH;
  } catch { return process.env.PATH; }
}

const up = async () => { try { return (await fetch(`${origin}/api/status`)).ok; } catch { return false; } };

async function waitForDaemon() {
  for (let i = 0; i < 240; i++) {
    if (await up()) return true;
    if (daemon?.exitCode != null) return false;
    await new Promise((r) => setTimeout(r, 250));
  }
  return false;
}

function fail(message) {
  dialog.showErrorBox("Opal", message);
  app.quit();
}

/** Starts the daemon as `pnpm start` does, after the install and build a fresh folder needs (as Opal.command does). */
function startDaemon() {
  const env = { ...process.env, PATH: loginPath(), EGG_PORT: PORT };
  const log = createWriteStream(join(app.getPath("logs"), "daemon.log"), { flags: "a" });
  const step = (cmd, args) => execFileSync(cmd, args, { cwd: root, env, stdio: ["ignore", log, log] });
  if (!existsSync(join(root, "node_modules"))) step("pnpm", ["install", "--frozen-lockfile"]);
  if (!existsSync(join(root, "apps", "web", "dist", "index.html"))) step("pnpm", ["build"]);
  // The user's own Node: the daemon drives the agents the user already has. It restarts itself on a release in place.
  daemon = spawn("node", [join(root, "apps", "daemon", "src", "main.ts"), "--serve-web"], { cwd: root, env, stdio: ["ignore", "pipe", "pipe"] });
  daemon.stdout.pipe(log);
  daemon.stderr.pipe(log);
  daemon.on("exit", (code) => { if (!quitting) fail(`Opal stopped (${code ?? "signal"}). Its log: ${join(app.getPath("logs"), "daemon.log")}`); });
}

function openWindow() {
  win = new BrowserWindow({
    width: 1440, height: 920, minWidth: 900, minHeight: 620, show: false,
    titleBarStyle: "hidden", trafficLightPosition: { x: 26, y: 29 }, backgroundColor: "#ffffff",
    webPreferences: { contextIsolation: true, sandbox: true, nodeIntegration: false },
  });
  win.once("ready-to-show", () => win.show());
  win.on("close", (e) => { if (!quitting) { e.preventDefault(); win.hide(); } });
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/.test(url)) { void shell.openExternal(url); return { action: "deny" }; }
    // A blank tab opened in the click, given its address later (a sign-in): kept unseen, its address goes to the browser.
    if (url === "about:blank") return { action: "allow", overrideBrowserWindowOptions: { show: false } };
    return { action: "deny" };
  });
  win.webContents.on("did-create-window", (child) => {
    const out = (e, url) => { if (/^https?:/.test(url)) { e.preventDefault?.(); void shell.openExternal(url); child.close(); } };
    child.webContents.on("will-navigate", out);
    child.webContents.on("did-start-navigation", (e) => out(e, e.url));
    setTimeout(() => { if (!child.isDestroyed()) child.close(); }, 10 * 60_000);
  });
  win.webContents.on("will-navigate", (e, url) => { if (!url.startsWith(origin)) { e.preventDefault(); if (/^https?:/.test(url)) void shell.openExternal(url); } });
  void win.loadURL(origin);
}

app.whenReady().then(async () => {
  if (!existsSync(join(root, "apps", "daemon", "src", "main.ts"))) return fail(`No Opal at ${root}. Run pnpm release in the staging folder first.`);
  // Only Opal's own page gets the camera, the microphone, the place and the clipboard.
  const allowed = new Set(["media", "fullscreen", "geolocation", "clipboard-read", "clipboard-sanitized-write", "notifications", "pointerLock"]);
  const own = (url) => typeof url === "string" && url.startsWith(origin);
  session.defaultSession.setPermissionRequestHandler((contents, permission, allow) => allow(own(contents.getURL()) && allowed.has(permission)));
  session.defaultSession.setPermissionCheckHandler((contents, permission, requestingOrigin) => own(requestingOrigin ?? contents?.getURL()) && allowed.has(permission));
  // Already running (Opal.command, pnpm start): use it, and leave it running on Quit.
  if (!(await up())) {
    try { startDaemon(); } catch (e) { return fail(`Opal could not start: ${e.message}`); }
    if (!(await waitForDaemon())) return fail(`Opal did not start. Its log: ${join(app.getPath("logs"), "daemon.log")}`);
  }
  openWindow();
});

app.on("second-instance", () => { win?.show(); win?.focus(); });
app.on("activate", () => { win?.show(); });
app.on("before-quit", () => { quitting = true; });
app.on("will-quit", () => { daemon?.kill("SIGTERM"); });
