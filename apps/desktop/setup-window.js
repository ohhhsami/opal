// The small window shown while Opal fetches what it needs (setup.js). It opens only when something is missing, stays
// at 100% until Opal answers, and on a failure waits for "Try again". Closing it quits.
import { app, BrowserWindow, ipcMain, net } from "electron";
import { createWriteStream } from "node:fs";
import { join } from "node:path";
import { missing, needed, prepare } from "./setup.js";

/** Resolves once nothing is missing with the daemon's environment and Node, and the window, if one opened, to close later. */
export async function setUp(o, here) {
  const log = createWriteStream(join(app.getPath("logs"), "setup.log"), { flags: "a" });
  o = { ...o, log, get: (url, init) => net.fetch(url, init) };
  let n = await needed(o);
  if (!missing(n).length) return { env: await prepare(o, n), node: n.node, win: null };
  log.write(`${new Date().toISOString()} ${o.app?.build ?? o.root} needs ${missing(n).join(", ")}\n`);
  const win = new BrowserWindow({
    width: 460, height: 320, resizable: false, maximizable: false, fullscreenable: false, show: false,
    titleBarStyle: "hidden", backgroundColor: "#ffffff", title: "Opal",
    webPreferences: { preload: join(here, "setup-preload.cjs"), contextIsolation: true, sandbox: true, nodeIntegration: false },
  });
  win.on("closed", () => app.quit());
  win.once("ready-to-show", () => win.show());
  await win.loadFile(join(here, "setup.html"));
  const send = (ch, v) => { if (!win.isDestroyed()) win.webContents.send(ch, v); };
  for (;;) {
    try {
      const env = await prepare(o, n, (f) => send("setup:progress", f));
      log.write(`${new Date().toISOString()} ready\n`);
      return { env, node: n.node, win };
    } catch (e) {
      log.write(`${new Date().toISOString()} ${e.stack ?? e}\n`);
      send("setup:fail", reason(e));
      await new Promise((r) => ipcMain.once("setup:retry", r));
      n = await needed(o);
    }
  }
}

/** One short line for the window: offline reads as offline, the rest as what the step said. */
function reason(e) {
  const m = String(e?.message ?? e);
  if (/ENOTFOUND|ERR_INTERNET_DISCONNECTED|ERR_NAME_NOT_RESOLVED|ENETUNREACH|stopped sending|fetch failed|ERR_CONNECTION/.test(m)) return "No connection";
  if (/ENOSPC/.test(m)) return "The disk is full";
  return m.length > 80 ? `${m.slice(0, 77)}...` : m;
}
