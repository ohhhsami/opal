// The desktop wrapper: Egg's own Chromium, so HTML-in-Canvas, WebGPU, the camera and the microphone are
// always there. It starts the daemon as a child process and opens one window on it.
import { app, BrowserWindow, session, shell } from "electron";
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const PORT = process.env.EGG_PORT ?? (existsSync(join(root, ".egg-in-use")) ? "4317" : "4318");
const origin = `http://127.0.0.1:${PORT}`;
let daemon = null;

async function waitForDaemon() {
  for (let i = 0; i < 80; i++) {
    try { if ((await fetch(`${origin}/api/status`)).ok) return; } catch { /* not up yet */ }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error("The daemon did not start");
}

app.whenReady().then(async () => {
  // Run the daemon on the user's own Node: it drives the agent the user already has.
  daemon = spawn(process.env.EGG_NODE ?? "node", [join(root, "apps", "daemon", "src", "main.ts")], { stdio: "inherit", env: { ...process.env, EGG_PORT: PORT } });
  await waitForDaemon();
  // Only Egg's own page gets the camera and the microphone.
  session.defaultSession.setPermissionRequestHandler((contents, permission, allow) => allow(contents.getURL().startsWith(origin) && ["media", "fullscreen"].includes(permission)));
  const win = new BrowserWindow({ width: 1440, height: 920, minWidth: 900, minHeight: 620, titleBarStyle: "hiddenInset", backgroundColor: "#00000000", webPreferences: { contextIsolation: true, sandbox: true, nodeIntegration: false } });
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https?:/.test(url)) void shell.openExternal(url); return { action: "deny" }; });
  win.webContents.on("will-navigate", (e, url) => { if (!url.startsWith(origin)) e.preventDefault(); });
  await win.loadURL(origin);
});

app.on("window-all-closed", () => app.quit());
app.on("quit", () => daemon?.kill());
