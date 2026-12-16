// Opal's own Chrome on this Mac (plan/47-logins.md), on a profile of its own. The window the owner signs in to is a
// bare Chrome: no debugging port, nothing attached, because Chrome tells every page it is automated as soon as a
// debugging port is open, and Google then refuses "Sign in with Google". Opal reads the session only after that window
// has quit, from Chrome started again without a window on the same profile, which reopens the last tabs.
import { spawn, type ChildProcess } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, readlinkSync, rmSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import type { Browser, BrowserContext, BrowserType } from "playwright-core";

const APP = "Google Chrome.app/Contents/MacOS/Google Chrome";
const PLACES = [join("/Applications", APP), join(homedir(), "Applications", APP)];
const PORT_WAIT_MS = 20_000;
const QUIT_WAIT_MS = 10_000;

/** Where Chrome is, or null. `EGG_LOGINS_CHROME` overrides it. */
export function chromePath(): string | null {
  const own = process.env.EGG_LOGINS_CHROME;
  if (own) return existsSync(own) ? own : null;
  return PLACES.find((p) => existsSync(p)) ?? null;
}

/** Chrome without a window, for the pages Opal renders: this Mac's Chrome wherever it is, else Playwright's own. */
export function launchHeadless(chromium: BrowserType): Promise<Browser> {
  const path = chromePath();
  return chromium.launch({ ...(path ? { executablePath: path } : { channel: "chrome" }), headless: true }).catch(() => chromium.launch({ headless: true }));
}

/** The sign-in window. `exited` settles when Chrome has quit, by the owner or by `quit`. */
export type ChromeWindow = { exited: Promise<void>; quit(): Promise<void> };
/** Chrome without a window, attached. */
export type OpenChrome = { browser: Browser; context: BrowserContext; close(): Promise<void> };
export type Chromes = {
  /** The last manual sign-in saved by this profile. Contains only a version. */
  binding(profile: string): string | null;
  remember(profile: string, version: string | null): void;
  window(o: { profile: string; url: string }): Promise<ChromeWindow>;
  /** At `url`, or with no `url` on the tabs the window had when it quit. */
  headless(o: { profile: string; url?: string }): Promise<OpenChrome>;
};

/** The last session's cookies come back at every start, session cookies included, so a sign-in outlives a quit. */
const common = (profile: string) => [`--user-data-dir=${profile}`, "--no-first-run", "--no-default-browser-check", "--restore-last-session"];

function prepare(profile: string, freshTabs: boolean): string {
  const path = chromePath();
  if (!path) throw new Error("Chrome is not installed");
  mkdirSync(profile, { recursive: true, mode: 0o700 });
  if (running(profile)) throw new Error("Opal's Chrome is already open");
  rmSync(join(profile, "DevToolsActivePort"), { force: true });
  if (freshTabs) for (const f of ["Sessions", "Sessions_Encrypted"]) rmSync(join(profile, "Default", f), { recursive: true, force: true });
  return path;
}

/** Chrome holds a profile with a link naming its host and process. */
function running(profile: string): boolean {
  let target = "";
  try { target = readlinkSync(join(profile, "SingletonLock")); } catch { return false; }
  const pid = Number(target.split("-").at(-1));
  if (!(pid > 0)) return false;
  try { process.kill(pid, 0); return true; } catch { return false; }
}

function quitter(proc: ChildProcess): { exited: Promise<void>; quit(): Promise<void> } {
  let gone = false;
  const exited = new Promise<void>((done) => proc.once("exit", () => { gone = true; done(); }));
  let quitting: Promise<void> | null = null;
  // Chrome quits in order on an interrupt, writing its cookies and tabs first. A TERM signal loses the cookies not yet
  // written, which is every cookie of a sign-in less than 30 seconds old.
  const quit = () => (quitting ??= (async () => {
    if (gone) return;
    proc.kill("SIGINT");
    await Promise.race([exited, new Promise((r) => setTimeout(r, QUIT_WAIT_MS))]);
    if (!gone) proc.kill("SIGKILL");
    await exited;
  })());
  return { exited, quit };
}

export const chromes: Chromes = {
  binding(profile) {
    try { return readFileSync(join(profile, "opal-sign-in"), "utf8"); }
    catch { return null; }
  },
  remember(profile, version) {
    const file = join(profile, "opal-sign-in");
    if (version === null) rmSync(file, { force: true });
    else writeFileSync(file, version, { mode: 0o600 });
  },
  async window({ profile, url }) {
    const path = prepare(profile, true);
    return quitter(spawn(path, [...common(profile), url], { stdio: "ignore" }));
  },

  async headless({ profile, url }) {
    const path = prepare(profile, Boolean(url));
    const proc = spawn(path, [...common(profile), "--remote-debugging-port=0", "--remote-debugging-address=127.0.0.1", "--headless", ...(url ? [url] : [])], { stdio: "ignore" });
    const { quit } = quitter(proc);
    const { chromium } = await import("playwright-core");
    let browser: Browser | undefined;
    const close = async () => { await browser?.close().catch(() => undefined); await quit(); };
    try {
      browser = await chromium.connectOverCDP(`http://127.0.0.1:${await portOf(join(profile, "DevToolsActivePort"), proc)}`, { timeout: 15_000 });
      // CDP can connect before Chrome creates its first tab or commits the startup
      // navigation. A sign-in redirect is valid here. The app checks it later (E9).
      const context = browser.contexts()[0];
      if (!context) throw new Error("Chrome did not open a window");
      const page = context.pages()[0] ?? await context.waitForEvent("page", { timeout: 15_000 });
      if (url || !context.pages().some(p => /^https?:\/\//.test(p.url()))) {
        await page.waitForURL(u => u.protocol === "https:" || u.protocol === "http:", { waitUntil: "commit", timeout: 15_000 });
      }
      return { browser, context, close };
    } catch (e) {
      await close();
      throw e;
    }
  },
};

/** The port Chrome wrote, once it has. */
async function portOf(file: string, proc: ChildProcess): Promise<number> {
  const until = Date.now() + PORT_WAIT_MS;
  while (Date.now() < until) {
    if (proc.exitCode !== null) throw new Error("Opal's Chrome is already open");
    if (existsSync(file)) {
      const port = Number(readFileSync(file, "utf8").split("\n")[0]);
      if (port > 0) return port;
    }
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error("Chrome did not start");
}
