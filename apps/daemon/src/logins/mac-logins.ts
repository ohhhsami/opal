// Logins, on the Mac (plan/47-logins.md). The owner signs in to a site in Opal's own Chrome; the session (cookies and
// page storage of that site's domain, never a password) goes once to the worker, which seals it. When a helper finds a
// session has run out, or every 12 hours, the same Chrome is opened without a window, still signed in, and the fresh
// session goes up again. Only one Chrome runs on the profile at a time.
import { join } from "node:path";
import { domainOf, inDomains, SESSION_MAX, sessionFor, siteOf, type LoginSession, type LoginsState, type LoginsView } from "@egg/schema";
import { CONFIG_DIR } from "../config.ts";
import type { Services } from "../services.ts";
import { launchChrome, type ChromeLauncher, type OpenChrome } from "./chrome.ts";

const SNAP_MS = 3_000;
const RENEW_EVERY_MS = 12 * 60 * 60 * 1000;
const RENEW_LOOK_MS = 60 * 60 * 1000;
const SETTLE_MS = 4_000;
/** Sign-in providers: a sign-in that ends on one keeps only the site's own domain, never the owner's identity there. */
const PROVIDERS = ["google.com", "apple.com", "microsoft.com", "microsoftonline.com", "live.com", "facebook.com", "okta.com", "auth0.com", "github.com", "x.com", "twitter.com", "linkedin.com"];

type Snap = { domains: string[]; session: LoginSession };
type Open = { site: string; chrome: OpenChrome; timer: NodeJS.Timeout; last: Snap | null; done: boolean };

export class MacLogins {
  private s: Services;
  private launch: ChromeLauncher;
  private profile: string;
  private open: Open | null = null;
  private failed: string | null = null;
  private lock: Promise<unknown> = Promise.resolve();
  private clock: NodeJS.Timeout | null = null;

  constructor(services: Services, launch: ChromeLauncher = launchChrome, profile = join(CONFIG_DIR, "logins-chrome")) {
    this.s = services;
    this.launch = launch;
    this.profile = profile;
  }

  /** One Chrome on the profile at a time. */
  private one<T>(fn: () => Promise<T>): Promise<T> {
    const run = this.lock.then(fn, fn);
    this.lock = run.catch(() => undefined);
    return run;
  }

  private put(site: string, snap: Snap): Promise<LoginsState> {
    return this.s.cloud.call<LoginsState>("PUT", `/logins/${encodeURIComponent(site)}`, snap);
  }

  async view(): Promise<LoginsView> {
    const base = { open: this.open?.site ?? null, failed: this.failed };
    if (!this.s.cloud.connected) return { cloud: false, logins: [], ...base };
    const { logins } = await this.s.cloud.call<LoginsState>("GET", "/logins");
    return { cloud: true, logins, ...base };
  }

  /** Opens Opal's Chrome at the site for the owner to sign in. */
  async begin(raw: string): Promise<void> {
    const site = siteOf(raw);
    if (!site) throw new Error("Not a site");
    if (this.open) await this.finish(false);
    this.failed = null;
    await this.one(async () => {
      const chrome = await this.launch({ profile: this.profile, url: `https://${site}`, headless: false });
      const open: Open = { site, chrome, last: null, done: false, timer: setInterval(() => void this.tick(open), SNAP_MS) };
      this.open = open;
      chrome.browser.on("disconnected", () => void this.finish(true, open).catch(() => undefined));
    });
  }

  /** Every few seconds the session is read, because Chrome drops a session's cookies when it quits. */
  private async tick(open: Open): Promise<void> {
    if (open.done) return;
    // On a Mac, Chrome stays open with no window: the last window closed means the owner is done.
    if (!open.chrome.context.pages().length) return void this.finish(true, open).catch(() => undefined);
    open.last = (await snap(open.chrome, open.site).catch(() => null)) ?? open.last;
  }

  /** Save (`keep`) or Cancel. Closing the window saves. */
  async finish(keep: boolean, open = this.open): Promise<void> {
    if (!open || open.done) return;
    open.done = true;
    clearInterval(open.timer);
    if (keep && open.chrome.browser.isConnected()) open.last = (await snap(open.chrome, open.site).catch(() => null)) ?? open.last;
    await open.chrome.close();
    if (this.open === open) this.open = null;
    if (!keep) return;
    if (!open.last?.session.cookies.length) { this.failed = "Nothing to keep: not signed in"; return; }
    await this.put(open.site, open.last).catch((e: Error) => { this.failed = e.message.slice(0, 160); throw e; });
  }

  /** The session ran out in the worker: Opal's Chrome, still signed in, sends a fresh one. False when it cannot. */
  renew(site: string): Promise<boolean> {
    return this.one(async () => {
      if (this.open || !this.s.cloud.connected) return false;
      const login = (await this.s.cloud.call<LoginsState>("GET", "/logins")).logins.find((l) => l.site === site);
      if (!login) return false;
      const chrome = await this.launch({ profile: this.profile, url: `https://${site}`, headless: true });
      try {
        const page = chrome.context.pages()[0] ?? (await chrome.context.newPage());
        await page.waitForLoadState("domcontentloaded", { timeout: 20_000 }).catch(() => undefined);
        await page.waitForTimeout(SETTLE_MS);
        if (await page.locator("input[type=password]:visible").count().catch(() => 0)) return false;
        const got = await snap(chrome, site, login.domains);
        if (!got.session.cookies.length) return false;
        await this.put(site, got);
        return true;
      } finally {
        await chrome.close();
      }
    });
  }

  /** Each login, one after another, unless the owner opens the window meanwhile. */
  async renewAll(): Promise<void> {
    if (!this.s.cloud.connected) return;
    const { logins } = await this.s.cloud.call<LoginsState>("GET", "/logins");
    for (const l of logins) {
      if (this.open) return;
      await this.renew(l.site).catch(() => false);
    }
    this.s.egg.db.setMeta("logins:renewed", new Date().toISOString());
  }

  start(): void {
    const look = () => {
      const last = Date.parse(this.s.egg.db.meta("logins:renewed") ?? "") || 0;
      if (Date.now() - last >= RENEW_EVERY_MS) void this.renewAll().catch(() => undefined);
    };
    this.clock = setInterval(look, RENEW_LOOK_MS);
    this.clock.unref?.();
  }

  async stop(): Promise<void> {
    if (this.clock) clearInterval(this.clock);
    this.clock = null;
    await this.finish(false).catch(() => undefined);
  }
}

/** The session of the site's domain, and of the last page's domain when it is another and not a sign-in provider. */
export async function snap(chrome: OpenChrome, site: string, saved?: string[]): Promise<Snap> {
  const pages = chrome.context.pages();
  const domains = saved?.length ? [...saved] : [domainOf(site)];
  if (!saved) {
    let last = "";
    try { last = new URL(pages.at(-1)?.url() ?? "").hostname; } catch { /* a blank page */ }
    const extra = last ? domainOf(last) : "";
    if (extra && !domains.includes(extra) && !PROVIDERS.includes(extra) && /\./.test(extra)) domains.push(extra);
  }
  const cookies = (await chrome.context.cookies())
    .filter((c) => inDomains(c.domain, domains) && c.value.length <= 8192)
    .map(({ name, value, domain, path, expires, httpOnly, secure, sameSite }) => ({ name, value, domain, path, expires, httpOnly, secure, sameSite }))
    .slice(0, 400);
  const origins: LoginSession["origins"] = [];
  for (const page of pages) {
    let origin = "";
    try { origin = new URL(page.url()).origin; } catch { continue; }
    if (!origin.startsWith("https://") || origins.some((o) => o.origin === origin)) continue;
    const items = await page.evaluate(() => Object.keys(localStorage).map((name) => ({ name, value: localStorage.getItem(name) ?? "" }))).catch(() => []);
    origins.push({ origin, localStorage: items.filter((i) => i.name.length <= 1024 && i.value.length <= 65536).slice(0, 400) });
  }
  let session = sessionFor({ cookies, origins }, domains);
  // Too heavy to send: the cookies alone, which is what keeps a sign-in.
  if (JSON.stringify(session).length > SESSION_MAX) session = { cookies: session.cookies, origins: [] };
  return { domains, session };
}
