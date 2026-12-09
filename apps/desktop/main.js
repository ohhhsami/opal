// The Mac app: Opal's own Chromium, so HTML-in-Canvas, WebGPU, the camera and the microphone are always there.
// It runs the daemon of one Opal folder and opens one window on it: on the owner's Mac the copy in use, named in
// opal.json; built with --standalone, the code the app carries. Either way what Opal needs is checked first, and what
// is missing is fetched behind a small window before the daemon starts (setup.js, plan/53-mac-app.md).
// Closing the window keeps Opal running, as Mac apps do; Quit stops the daemon it started.
import { app, BrowserWindow, desktopCapturer, dialog, net, session, shell, systemPreferences } from "electron";
import { execFileSync, spawn } from "node:child_process";
import { createWriteStream, existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { refresh } from "./latest.js";
import { BARE_PATH, majorsOf } from "./setup.js";
import { setUp } from "./setup-window.js";

const here = dirname(fileURLToPath(import.meta.url));
// Packaged, the folder is written into the app; run from source, it is this checkout. EGG_ROOT overrides both.
const baked = (() => { try { return JSON.parse(readFileSync(join(here, "opal.json"), "utf8")); } catch { return {}; } })();
// A standalone app keeps its own Node, packages and code here. OPAL_SUPPORT moves it, for tests.
if (process.env.OPAL_SUPPORT) { app.setPath("userData", process.env.OPAL_SUPPORT); app.setAppLogsPath(join(process.env.OPAL_SUPPORT, "logs")); }
const bundle = baked.bundle ?? null;
const support = app.getPath("userData");
const root = process.env.EGG_ROOT ?? (bundle ? join(support, "opal") : baked.root) ?? join(here, "..", "..");
const PORT = process.env.EGG_PORT ?? (bundle || existsSync(join(root, ".egg-in-use")) ? "4317" : "4318");
const origin = `http://127.0.0.1:${PORT}`;

let daemon = null;
let win = null;
let quitting = false;

if (!app.requestSingleInstanceLock()) app.quit();

/** A Mac app opened from Finder gets a bare PATH. The login shell's is the one that finds node, pnpm and the agents. */
let path = null;
function loginPath() {
  if (process.env.OPAL_SETUP_BARE) return BARE_PATH;
  try {
    const out = execFileSync(process.env.SHELL || "/bin/zsh", ["-ilc", 'printf "\\n__OPAL_PATH__%s" "$PATH"'], { encoding: "utf8", timeout: 15000, stdio: ["ignore", "pipe", "ignore"] });
    path ??= out.split("__OPAL_PATH__").pop().trim() || process.env.PATH;
  } catch { path ??= process.env.PATH; }
  return path;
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

/** Starts the daemon as `pnpm start` does, with the Node and PATH the check settled on (`setup`, from setup.js). */
function startDaemon(setup) {
  const env = { ...process.env, PATH: loginPath(), ...setup.env, EGG_PORT: PORT };
  const log = createWriteStream(join(app.getPath("logs"), "daemon.log"), { flags: "a" });
  // The daemon drives the agents the user already has, so their own PATH follows. It restarts itself on a release in place.
  daemon = spawn(setup.node, [join(root, "apps", "daemon", "src", "main.ts"), "--serve-web"], { cwd: root, env, stdio: ["ignore", "pipe", "pipe"] });
  daemon.stdout.pipe(log);
  daemon.stderr.pipe(log);
  daemon.on("exit", (code) => { if (!quitting) fail(`Opal stopped (${code ?? "signal"}). Its log: ${join(app.getPath("logs"), "daemon.log")}`); });
}

/**
 * macOS keeps its own yes or no for the microphone and camera, per app. Without a yes the page sees no device at all
 * ("Requested device not found"), where the same page in Chrome works. So the app asks macOS first, and when the answer
 * was no, opens the pane where it is changed and refuses, so the page says to allow the microphone.
 */
async function macAllows(types) {
  if (process.platform !== "darwin") return true;
  for (const kind of types.map((t) => ({ audio: "microphone", video: "camera" })[t]).filter(Boolean)) {
    const status = systemPreferences.getMediaAccessStatus(kind);
    if (status === "granted") continue;
    if (status === "not-determined" && (await systemPreferences.askForMediaAccess(kind))) continue;
    void shell.openExternal(`x-apple.systempreferences:com.apple.preference.security?Privacy_${kind === "microphone" ? "Microphone" : "Camera"}`);
    return false;
  }
  return true;
}

/**
 * Computer use (plan/59-computer-use.md): the daemon this app started runs cua-driver, so macOS asks this app for
 * Accessibility and Screen Recording. The app says what is allowed; the page asks through `opal-app:computer`.
 * A daemon started elsewhere (Opal.command) answers to its own app, so it is told nothing.
 */
const macComputer = () => ({ accessibility: systemPreferences.isTrustedAccessibilityClient(false), screen: systemPreferences.getMediaAccessStatus("screen") === "granted" });
function tellComputer() {
  if (process.platform !== "darwin" || !daemon) return;
  void net.fetch(`${origin}/api/computer/allowed`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(macComputer()) }).catch(() => undefined);
}
async function askComputer() {
  if (process.platform !== "darwin") return;
  // Accessibility: macOS shows its own prompt with a way to System Settings. Screen Recording: asking for a screen adds
  // Opal to the list and prompts; once refused, only System Settings changes it.
  if (!systemPreferences.isTrustedAccessibilityClient(true)) { tellComputer(); return; }
  if (systemPreferences.getMediaAccessStatus("screen") !== "granted") {
    await desktopCapturer.getSources({ types: ["screen"], thumbnailSize: { width: 1, height: 1 } }).catch(() => undefined);
    if (systemPreferences.getMediaAccessStatus("screen") !== "granted") void shell.openExternal("x-apple.systempreferences:com.apple.preference.security?Privacy_ScreenCapture");
  }
  tellComputer();
}

function openWindow() {
  win = new BrowserWindow({
    width: 1440, height: 920, minWidth: 900, minHeight: 620, show: false,
    titleBarStyle: "hidden", trafficLightPosition: { x: 26, y: 29 }, backgroundColor: "#ffffff",
    webPreferences: { contextIsolation: true, sandbox: true, nodeIntegration: false },
  });
  win.once("ready-to-show", () => win.show());
  win.on("close", (e) => { if (!quitting) { e.preventDefault(); win.hide(); } });
  // Back from System Settings: what macOS allows may have changed.
  win.on("focus", tellComputer);
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/.test(url)) { void shell.openExternal(url); return { action: "deny" }; }
    if (url === "opal-app:computer") { void askComputer(); return { action: "deny" }; }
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
  if (!bundle && !existsSync(join(root, "apps", "daemon", "src", "main.ts"))) return fail(`No Opal at ${root}. Run pnpm release in the staging folder first.`);
  // Already running (Opal.command, pnpm start): use it, and leave it running on Quit. Else what Opal needs is checked
  // and anything missing fetched first, behind the setup window, which stays at 100% until Opal answers.
  const running = await up();
  const rt = bundle ? join(support, "runtime") : join(root, ".runtime");
  const o = {
    root, rt, path: loginPath(), majors: bundle?.majors ?? majorsOf(root), prune: !running,
    app: bundle ? { archive: join(process.resourcesPath, "opal.tar.gz"), build: bundle.build, store: join(support, "store") } : undefined,
    bare: !!process.env.OPAL_SETUP_BARE, chromeDir: process.env.OPAL_CHROME_DIR,
  };
  const setup = bundle || !running ? await setUp(o, here) : null;
  // Only Opal's own page gets the camera, the microphone, the place and the clipboard.
  const allowed = new Set(["media", "fullscreen", "geolocation", "clipboard-read", "clipboard-sanitized-write", "notifications", "pointerLock"]);
  const own = (url) => typeof url === "string" && url.startsWith(origin);
  session.defaultSession.setPermissionRequestHandler((contents, permission, allow, details) => {
    if (!own(contents.getURL()) || !allowed.has(permission)) return allow(false);
    if (permission !== "media") return allow(true);
    macAllows(details.mediaTypes ?? []).then(allow, () => allow(false));
  });
  session.defaultSession.setPermissionCheckHandler((contents, permission, requestingOrigin) => own(requestingOrigin ?? contents?.getURL()) && allowed.has(permission));
  if (!(await up())) {
    try { startDaemon(setup); } catch (e) { return fail(`Opal could not start: ${e.message}`); }
    if (!(await waitForDaemon())) return fail(`Opal did not start. Its log: ${join(app.getPath("logs"), "daemon.log")}`);
  }
  openWindow();
  tellComputer();
  win.once("ready-to-show", () => { if (setup?.win && !setup.win.isDestroyed()) { setup.win.removeAllListeners("closed"); setup.win.close(); } });
  // Once a day, a newer Node, pnpm or git than the ones Opal fetched is put beside them, for the next start.
  const note = createWriteStream(join(app.getPath("logs"), "setup.log"), { flags: "a" });
  refresh(rt, { majors: o.majors, get: (url, init) => net.fetch(url, init) })
    .then((taken) => taken.length && note.write(`${new Date().toISOString()} newer: ${taken.join(", ")}\n`))
    .catch((e) => note.write(`${new Date().toISOString()} no check for newer: ${e.message}\n`));
});

app.on("second-instance", () => { win?.show(); win?.focus(); });
app.on("activate", () => { win?.show(); });
app.on("before-quit", () => { quitting = true; });
app.on("will-quit", () => { daemon?.kill("SIGTERM"); });
