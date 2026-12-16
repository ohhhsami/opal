// Logins, on the Mac (plan/47-logins.md). The owner signs in to a site in Opal's own Chrome, which nothing watches
// while it is open. When it quits, by Save or by the owner, the same profile is opened again without a window and the
// session (cookies and page storage of that site's domain, never a password) goes once to the worker, which seals it.
// When a helper finds a session has run out, or every 12 hours, the same is done at the site. One Chrome at a time.
import { createHash } from "node:crypto";
import { join } from "node:path";
import { domainOf, googleAppPath, inDomains, SESSION_MAX, sessionFor, siteBinding, siteOf, type LoginSession, type LoginsState, type LoginsView } from "@egg/schema";
import { CONFIG_DIR } from "../config.ts";
import { appsChanged } from "../cloud/app-access.ts";
import type { Services } from "../services.ts";
import { chromes as realChromes, type Chromes, type ChromeWindow, type OpenChrome } from "./chrome.ts";
import { verifyGoogleApp } from "./google-app.ts";

const RENEW_EVERY_MS = 12 * 60 * 60 * 1000;
const RENEW_LOOK_MS = 60 * 60 * 1000;
const SETTLE_MS = 4_000;
/** Sign-in providers: a sign-in that ends on one keeps only the site's own domain, never the owner's identity there. */
const PROVIDERS = ["google.com", "apple.com", "microsoft.com", "microsoftonline.com", "live.com", "facebook.com", "okta.com", "auth0.com", "github.com", "x.com", "twitter.com", "linkedin.com"];

type Snap = { domains: string[]; session: LoginSession };
type Open = { profile: string; site: string; window: ChromeWindow; done?: Promise<void> };

export class MacLogins {
  private s: Services;
  private chromes: Chromes;
  private base: string;

  // A sign-in for one site must not change the cookies renewed for another
  // site on the same provider domain. Keep each profile local to its owner (E9).
  private profile(site: string): string {
    const owner = this.s.cloud.own ? this.s.reach.setupMark : this.s.keys.networkAccount?.id;
    if (!this.s.cloud.connected || !owner) throw new Error("Sign in to Opal first");
    return this.base + "-" + createHash("sha256").update(JSON.stringify([owner, site])).digest("hex");
  }
  private open: Open | null = null;
  private failed: string | null = null;
  private lock: Promise<unknown> = Promise.resolve();
  private clock: NodeJS.Timeout | null = null;

  constructor(services: Services, chromes: Chromes = realChromes, profile = join(CONFIG_DIR, "logins-chrome")) {
    this.s = services;
    this.chromes = chromes;
    this.base = profile;
  }

  /** One Chrome on the profile at a time. */
  private one<T>(fn: () => Promise<T>): Promise<T> {
    const run = this.lock.then(fn, fn);
    this.lock = run.catch(() => undefined);
    return run;
  }

  private async put(site: string, snap: Snap, renewing?: string): Promise<LoginsState> {
    const result = await this.s.cloud.call<LoginsState>("PUT", `/logins/${encodeURIComponent(site)}`, renewing ? { ...snap, renewing } : snap);
    appsChanged(this.s);
    return result;
  }

  localState() { return { open: this.open?.site ?? null, failed: this.failed }; }

  /** Only the Mac profile that saved this exact account can renew it (E9). */
  hasProfile(site: string, at: string): boolean {
    try { return this.chromes.binding(this.profile(site)) === at; }
    catch { return false; }
  }

  async view(): Promise<LoginsView> {
    const base = this.localState();
    if (!this.s.cloud.connected) return { cloud: false, logins: [], ...base };
    if (!this.s.cloud.own && !this.s.reach.begun) return { cloud: true, logins: [], ...base };
    const { logins } = await this.s.cloud.call<LoginsState>("GET", "/logins");
    return { cloud: true, logins, ...base };
  }

  /** Opens Opal's Chrome at the site for the owner to sign in. */
  async begin(raw: string): Promise<void> {
    const site = siteOf(raw);
    if (!site) throw new Error("Not a site");
    const profile = this.profile(site);
    if (this.open) await this.finish(false);
    this.failed = null;
    await this.one(async () => {
      if (profile !== this.profile(site)) return;
      // Even a cancelled window may have switched accounts. Only a successful
      // save authorizes this profile to renew the session again.
      this.chromes.remember(profile, null);
      const window = await this.chromes.window({ profile, url: `https://${site}${googleAppPath(site) ?? ""}` });
      const open: Open = { profile, site, window };
      this.open = open;
      void window.exited.then(() => this.finish(true, open)).catch(() => undefined);
    });
  }

  /** Save (`keep`) or Cancel. Quitting Chrome saves. */
  finish(keep: boolean, open = this.open): Promise<void> {
    // Save and the window's exit often arrive together. Both wait for verification.
    if (!open) return Promise.resolve();
    return open.done ??= this.closeWindow(keep, open);
  }

  private async closeWindow(keep: boolean, open: Open): Promise<void> {
    try {
      await open.window.quit();
      if (!keep || !this.s.cloud.connected || open.profile !== this.profile(open.site)) return;
      const got = await this.one(() => this.read(open.site, open.profile)).catch((e: Error) => { this.failed = e.message.slice(0, 160); return null; });
      if (!got || !this.s.cloud.connected || open.profile !== this.profile(open.site)) return;
      if (!got.session.cookies.length) { this.failed = "Nothing to keep: not signed in"; return; }
      const saved = await this.put(open.site, got).catch((e: Error) => { this.failed = e.message.slice(0, 160); throw e; });
      const login = saved.logins.find(l => l.site === open.site);
      if (login) this.chromes.remember(open.profile, siteBinding(login).at);
    } finally {
      if (this.open === open) this.open = null;
    }
  }

  /** Verify the selected site in its own profile before saving or renewing it. */
  private async read(site: string, profile: string, saved?: string[]): Promise<Snap> {
    const path = googleAppPath(site);
    const chrome = await this.chromes.headless({ profile, url: saved ? `https://${site}${path ?? ""}` : undefined });
    try {
      await settle(chrome);
      if (!path && saved) {
        const page = chrome.context.pages().find(p => inDomains(hostOf(p.url()), saved)) ?? chrome.context.pages()[0];
        if (!page || await page.locator("input[type=password]:visible").count()) throw new Error("Not signed in");
      }
      const captured = await snap(chrome, site, saved);
      if (path) {
        const googleAccount = await verifyGoogleApp(chrome, site, path, captured.session);
        if (googleAccount) captured.session = { ...captured.session, googleAccount };
      }
      return captured;
    } finally {
      await chrome.close();
    }
  }

  /** The session ran out in the worker: Opal's Chrome, still signed in, sends a fresh one. False when it cannot. */
  renew(site: string): Promise<boolean> {
    return this.one(async () => {
      if (this.open || !this.s.cloud.connected) return false;
      const profile = this.profile(site);
      const login = (await this.s.cloud.call<LoginsState>("GET", "/logins")).logins.find((l) => l.site === site);
      if (!login || profile !== this.profile(site)) return false;
      // Never take the Hub's latest version as evidence that this Mac saved it.
      if (this.chromes.binding(profile) !== siteBinding(login).at) return false;
      const got = await this.read(site, profile, login.domains).catch(() => null);
      if (!got?.session.cookies.length || profile !== this.profile(site)) return false;
      if (this.chromes.binding(profile) !== siteBinding(login).at) return false;
      const saved = await this.put(site, got, login.at);
      const renewed = saved.logins.find(l => l.site === site);
      return !!renewed && siteBinding(renewed).at === siteBinding(login).at;
    });
  }

  /** Each login, one after another, unless the owner opens the window meanwhile. */
  async renewAll(): Promise<void> {
    if (!this.s.cloud.connected || (!this.s.cloud.own && !this.s.reach.begun)) return;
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

const hostOf = (url: string): string => { try { return new URL(url).hostname; } catch { return ""; } };

/** Every tab loaded, and a moment for the site's scripts to write their storage. */
async function settle(chrome: OpenChrome): Promise<void> {
  await Promise.all(chrome.context.pages().map((p) => p.waitForLoadState("domcontentloaded", { timeout: 20_000 }).catch(() => undefined)));
  await chrome.context.pages()[0]?.waitForTimeout(SETTLE_MS);
}

/** The session of the site's domain, and of the last site tab's domain when it is another and not a sign-in provider. */
export async function snap(chrome: OpenChrome, site: string, saved?: string[]): Promise<Snap> {
  const pages = chrome.context.pages();
  // Google shares a parent domain. A sibling tab is never part of this save.
  const google = domainOf(site) === "google.com";
  const domains = !google && saved?.length ? [...saved] : [domainOf(site)];
  if (!google && !saved) {
    const last = pages.map((p) => hostOf(p.url())).filter((h) => /\./.test(h) && !PROVIDERS.includes(domainOf(h))).at(-1);
    const extra = last ? domainOf(last) : "";
    if (extra && !domains.includes(extra)) domains.push(extra);
  }
  const cookies = (await chrome.context.cookies())
    .filter((c) => inDomains(c.domain, domains) && c.value.length <= 8192)
    .filter(c => !google || c.domain === ".google.com" || c.domain.replace(/^\./, "") === site)
    .map(({ name, value, domain, path, expires, httpOnly, secure, sameSite }) => ({ name, value, domain, path, expires, httpOnly, secure, sameSite }))
    .slice(0, 400);
  const origins: LoginSession["origins"] = [];
  for (const page of pages) {
    let origin = "";
    try { origin = new URL(page.url()).origin; } catch { continue; }
    if (!origin.startsWith("https://") || (google && origin !== "https://" + site) || origins.some((o) => o.origin === origin)) continue;
    const items = await page.evaluate(() => Object.keys(localStorage).map((name) => ({ name, value: localStorage.getItem(name) ?? "" }))).catch(() => []);
    origins.push({ origin, localStorage: items.filter((i) => i.name.length <= 1024 && i.value.length <= 65536).slice(0, 400) });
  }
  let session = sessionFor({ cookies, origins }, domains);
  // Too heavy to send: the cookies alone, which is what keeps a sign-in.
  if (JSON.stringify(session).length > SESSION_MAX) session = { cookies: session.cookies, origins: [] };
  return { domains, session };
}
