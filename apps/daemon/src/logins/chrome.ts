// Opal's own Chrome on this Mac (plan/47-logins.md): a plain Chrome with a profile of its own, started with a debugging
// port on 127.0.0.1 so Opal can read the session the owner signed in to. Not an automated browser: no automation
// flags, no mock keychain, so sites see an ordinary Chrome and the profile stays signed in between starts.
import { spawn, type ChildProcess } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, rmSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import type { Browser, BrowserContext } from "playwright-core";

const APP = "Google Chrome.app/Contents/MacOS/Google Chrome";
const PLACES = [join("/Applications", APP), join(homedir(), "Applications", APP)];

/** Where Chrome is, or null. `EGG_LOGINS_CHROME` overrides it. */
export function chromePath(): string | null {
  const own = process.env.EGG_LOGINS_CHROME;
  if (own) return existsSync(own) ? own : null;
  return PLACES.find((p) => existsSync(p)) ?? null;
}

export type OpenChrome = {
  browser: Browser;
  context: BrowserContext;
  /** Ends Chrome. Safe to call twice. */
  close(): Promise<void>;
};
export type ChromeLauncher = (opts: { profile: string; url: string; headless: boolean }) => Promise<OpenChrome>;

const PORT_WAIT_MS = 20_000;

/** Starts Chrome on `profile` at `url` and attaches to it. */
export const launchChrome: ChromeLauncher = async ({ profile, url, headless }) => {
  const path = chromePath();
  if (!path) throw new Error("Chrome is not installed");
  mkdirSync(profile, { recursive: true, mode: 0o700 });
  const portFile = join(profile, "DevToolsActivePort");
  rmSync(portFile, { force: true });
  const args = [`--user-data-dir=${profile}`, "--remote-debugging-port=0", "--remote-debugging-address=127.0.0.1",
    "--no-first-run", "--no-default-browser-check", ...(headless ? ["--headless"] : []), url];
  const proc = spawn(path, args, { stdio: "ignore" });
  const exited = new Promise<void>((done) => proc.once("exit", () => done()));
  const port = await portOf(portFile, proc);
  const { chromium } = await import("playwright-core");
  let browser: Browser;
  try {
    browser = await chromium.connectOverCDP(`http://127.0.0.1:${port}`, { timeout: 15_000 });
  } catch (e) {
    proc.kill();
    throw e;
  }
  const context = browser.contexts()[0]!;
  let closing: Promise<void> | null = null;
  const close = () => (closing ??= (async () => {
    // Chrome writes its cookies to the profile as it quits, which keeps the owner signed in for the next start.
    await browser.newBrowserCDPSession().then((s) => s.send("Browser.close")).catch(() => undefined);
    await Promise.race([exited, new Promise((r) => setTimeout(r, 5_000))]);
    if (proc.exitCode === null) proc.kill();
    await browser.close().catch(() => undefined);
  })());
  return { browser, context, close };
};

/** The port Chrome wrote, once it has. A Chrome already open on this profile takes the start and quits this one. */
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
  proc.kill();
  throw new Error("Chrome did not start");
}
