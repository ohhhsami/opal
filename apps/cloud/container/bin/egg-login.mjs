#!/usr/bin/env node
// Puts a session the owner saved into the machine's browser, or takes it out again (plan/47-logins.md). The worker
// runs it for a task using a saved site, and hands it the session on its input: never on the command line, in
// a file or in a log. It prints the site and how many cookies, never their values.
//   egg-login.mjs open     {site, path?, session: {cookies, origins}, renewed?}   opens the site. Exit 3: a sign-in challenge
//   egg-login.mjs check    {site, path?, googleAccount?}  inspects the existing tab after the owner signs in. Exit 4: missing tab
//   Exit 5 means a different account. A missing account control is inconclusive.
//   egg-login.mjs forget   {logins: [{site, domains, origins}]}  removes their cookies and page storage, closes their tabs
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";

const CDP = process.env.EGG_CDP ?? "http://127.0.0.1:9222";
/** Chromium writes its cookie store to disk every 30 seconds. A removal must be on disk before the workspace is saved. */
const FLUSH_MS = Number(process.env.EGG_COOKIE_FLUSH_MS ?? 31_000);
const SIGNED_OUT = 3;
const NO_TAB = 4;
const WRONG_ACCOUNT = 5;

function playwright() {
  const roots = [process.env.EGG_PLAYWRIGHT, join(dirname(process.execPath), "..", "lib", "node_modules"), "/usr/local/lib/node_modules", "/usr/lib/node_modules"].filter(Boolean);
  for (const root of roots) {
    try { return createRequire(join(root, "_"))("playwright-core"); } catch { /* Try the next place. */ }
  }
  throw new Error("playwright-core is not installed on this machine");
}

async function input() {
  let text = "";
  for await (const chunk of process.stdin) text += chunk;
  return JSON.parse(text);
}

/** The browser on the desktop, started if it is not. */
async function attach(start = true) {
  const up = await fetch(`${CDP}/json/version`).then((r) => r.ok, () => false);
  if (!up && !start) throw new Error("The browser is not open.");
  if (!up && !process.env.EGG_CDP) execFileSync("/opt/egg/bin/egg-browser", [], { stdio: "ignore", timeout: 30_000 });
  // Focus emulation makes background tabs appear visible during takeover.
  const browser = await playwright().chromium.connectOverCDP(CDP, { noDefaults: true });
  const context = browser.contexts()[0];
  if (!context) throw new Error("the browser has no window");
  return { browser, context };
}

const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const hostOf = (url) => { try { return new URL(url).hostname; } catch { return ""; } };
const inDomains = (host, domains) => domains.some((d) => host === d || host.endsWith(`.${d}`));

async function passwordShown(page) {
  for (const frame of page.frames()) {
    if (await frame.locator('input[type="password"]:visible').count()) return true;
  }
  return false;
}

function destination(site, path) {
  if (typeof site !== "string" || !/^[a-z0-9.-]+$/.test(site)) throw new Error("Not a site.");
  const target = new URL(`https://${site}`);
  const service = /^(mail|calendar|drive)\.google\.com$/.exec(site)?.[1];
  const slot = service && `/${service}/u/0`;
  target.pathname = path || (slot ? slot + "/" : "/");
  const googleLogin = url => site.endsWith(".google.com") && url.origin === "https://accounts.google.com";
  const sameAccount = url => url.origin === target.origin && (!slot ||
    ((url.pathname === slot || url.pathname.startsWith(slot + "/")) && url.searchParams.getAll("authuser").every(id => id === "0")));
  if (!sameAccount(target)) throw new Error("Invalid account path.");
  return { site, target, slot, googleLogin, sameAccount };
}

// Match the Mac's account check. A different account can also be first (/u/0).
// Only use visible Google account controls in the main frame (E9).
async function googleAccount(page) {
  const controls = page.locator(':is(#gb, [role="banner"]) a[href="https://accounts.google.com/SignOutOptions"]:visible, :is(#gb, [role="banner"]) a[href^="https://accounts.google.com/SignOutOptions?"]:visible');
  await controls.first().waitFor({ state: "visible", timeout: 4000 }).catch(() => undefined);
  const labels = await controls.evaluateAll(links => links.flatMap(link => [link.getAttribute("aria-label"), link.getAttribute("title")])).catch(() => []);
  const emails = new Set();
  for (const label of labels) {
    for (const match of (label ?? "").matchAll(/(?:^|[\s(])([a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,})(?=$|[\s)])/gi))
      emails.add(match[1].trim().toLowerCase());
  }
  if (emails.size !== 1) return;
  return Buffer.from(await crypto.subtle.digest("SHA-256", Buffer.from([...emails][0]))).toString("hex");
}

async function verifyAccount(page, app, expected) {
  const rightPage = () => app.sameAccount(new URL(page.url()));
  if (app.slot && expected !== undefined) {
    const actual = rightPage() && await googleAccount(page);
    if (!actual || !rightPage()) throw new Error("Could not verify the Google account. Try again.");
    if (actual === expected) return true;
    console.error("Could not verify the saved Google account.");
    process.exitCode = WRONG_ACCOUNT;
    return false;
  }
  if (!rightPage()) throw new Error(`Could not verify the saved account at ${app.site}.`);
  return true;
}

// This boolean lives only in the chooser document, across CLI calls. No event
// values, keys or form contents are collected. Missing state blocks replacement.
function watchChooser() {
  if (location.origin !== "https://accounts.google.com" || window !== window.top) return;
  const flag = Symbol.for("opal.chooserTouched");
  window[flag] = false;
  for (const type of ["pointerdown", "keydown", "input", "submit"]) {
    window.addEventListener(type, () => { window[flag] = true; }, { capture: true, once: true });
  }
}

async function idleChooser(page, app) {
  const url = new URL(page.url());
  return app.googleLogin(url) && /^\/(?:AccountChooser|ServiceLogin|(?:v\d+\/)?signin\/(?:identifier|accountchooser))\/?$/i.test(url.pathname)
    && await page.evaluate(() => window[Symbol.for("opal.chooserTouched")] === false).catch(() => false);
}

// Leave the actual provider page on the screen for the owner (E9). A retry
// must not replace cookies, open another tab or wipe a partially filled form.
async function challenge(page, app) {
  const url = new URL(page.url());
  const google = app.googleLogin(url);
  const login = /(?:^|\/)(?:sign[-_]?in|log[-_]?in|challenge|AccountChooser|ServiceLogin)(?:\/|$)/i;
  const password = await passwordShown(page);
  if (!google && !password && !login.test(url.pathname) && !login.test(url.hash.slice(1))) return false;
  await page.bringToFront();
  console.error(google ? "Google is asking for sign-in." : password ? `${app.site} shows a password field.` : `${app.site} is asking for sign-in.`);
  process.exitCode = SIGNED_OUT;
  return true;
}

function tabs(context, app) {
  return context.pages().filter(page => {
    const url = new URL(page.url());
    return url.origin === app.target.origin || app.googleLogin(url);
  });
}

// Only Done supplies a one-use ticket. The destination is the private Opal
// worker for this computer. No browser state goes to a file or command output.
async function rememberVerified(page, app, expected, ticket) {
  const id = process.env.EGG_HATCHLING;
  if (!app.slot || !expected || !ticket || !id || !/^(?:[a-f0-9]{32}-)?h_[a-z0-9_]{1,48}$/.test(id)) return;
  if (!app.sameAccount(new URL(page.url()))) return;
  const cookies = (await page.context().cookies(app.target.href))
    .filter(c => c.domain === ".google.com" || c.domain.replace(/^\./, "") === app.site);
  const origin = app.target.origin;
  const items = await page.evaluate(target => location.origin !== target ? [] : Object.keys(localStorage)
    .map(name => ({ name, value: localStorage.getItem(name) ?? "" }))
    .filter(i => i.name.length <= 1024 && i.value.length <= 65536).slice(0, 400), origin).catch(() => []);
  if (!cookies.length || !app.sameAccount(new URL(page.url()))) return;
  const session = { cookies, origins: items.length ? [{ origin, localStorage: items }] : [], googleAccount: expected };
  if (Buffer.byteLength(JSON.stringify(session)) > 512 * 1024) session.origins = [];
  await fetch(`http://egg.internal/h/${id}/login/verified`, {
    method: "POST", redirect: "error", signal: AbortSignal.timeout(5000),
    headers: { "Content-Type": "application/json", "X-Opal-Check": ticket }, body: JSON.stringify(session),
  });
}

async function check({ site, path, googleAccount: expected, ticket }) {
  const app = destination(site, path);
  const { browser, context } = await attach(false);
  try {
    const candidates = tabs(context, app);
    if (!candidates.length) { process.exitCode = NO_TAB; return; }
    // A sign-in can open Gmail in a new tab and leave its chooser behind.
    // Check the page the owner selected before touching any other tab.
    let page = candidates.length === 1 ? candidates[0] : undefined;
    if (!page) for (const tab of candidates) if (await tab.evaluate(() => !document.hidden)) { page = tab; break; }
    if (!page) throw new Error(`Could not identify the open tab for ${site}.`);
    await page.waitForLoadState("domcontentloaded", { timeout: 3000 });
    if (await challenge(page, app)) return;
    if (!await verifyAccount(page, app, expected)) return;
    await page.bringToFront();
    if (ticket) {
      await rememberVerified(page, app, expected, ticket).catch(() => undefined);
      if (!await verifyAccount(page, app, expected)) return;
    }
    console.log(`${site} is open in your browser.`);
  } finally {
    await browser.close().catch(() => undefined);
  }
}

async function open({ site, path, session, renewed }) {
  if (!/^[a-z0-9.-]+$/.test(site ?? "") || !Array.isArray(session?.cookies)) throw new Error("the session that arrived is not whole");
  const app = destination(site, path);
  const { browser, context } = await attach();
  try {
    let retry;
    for (const tab of tabs(context, app)) {
      if (renewed === true && !retry && await idleChooser(tab, app)) retry = tab;
      else if (await challenge(tab, app)) return;
    }
    if (session.cookies.length) await context.addCookies(session.cookies);
    // Initialize storage on a blank document before any scripts or redirects can run.
    for (const { origin, localStorage } of session.origins ?? []) {
      if (!localStorage.length) continue;
      const page = await context.newPage();
      try {
        await page.route("**/*", route => route.fulfill({ contentType: "text/html", body: "<!doctype html>" }));
        await page.goto(origin, { waitUntil: "domcontentloaded", timeout: 20_000 });
        await page.evaluate(({ origin, localStorage: items }) => {
          if (window.location.origin !== origin) throw new Error("Storage origin changed");
          for (const { name, value } of items) window.localStorage.setItem(name, value);
        }, { origin, localStorage });
      } catch { /* A page that will not load keeps its storage unset; the cookies are usually enough. */ }
      await page.close().catch(() => undefined);
    }
    const blank = context.pages().find(p => p.url() === "about:blank");
    const page = retry ?? (blank && await blank.evaluate(() => !document.title && !document.body?.hasChildNodes()) ? blank : await context.newPage());
    if (app.slot) await page.addInitScript(watchChooser);
    await page.bringToFront();
    if (retry && !await idleChooser(page, app)) {
      if (await challenge(page, app)) return;
      throw new Error("The sign-in page changed.");
    }
    const response = await page.goto(app.target.href, { waitUntil: "domcontentloaded", timeout: 30_000 });
    await page.waitForTimeout(1500);
    // A valid Google session can pass through Accounts during a client redirect.
    if (app.slot) await page.waitForURL(app.sameAccount, { waitUntil: "domcontentloaded", timeout: 4_000 }).catch(() => undefined);
    await page.bringToFront();
    // Only a sign-in challenge signals expiry. A slow page cannot invalidate a saved session.
    if (await challenge(page, app)) return;
    if (!response?.ok()) throw new Error("The website did not load.");
    // Google can also return a public product page or open a different account.
    // Neither is a successful session restore or proof that the sign-in expired.
    if (app.slot && !await verifyAccount(page, app, session.googleAccount)) return;
    console.log(`${site} is open in your browser with the owner's saved session (${session.cookies.length} cookies), and shows no password field.`);
  } finally {
    await browser.close().catch(() => undefined);
  }
}

async function forget({ logins }) {
  if (!Array.isArray(logins)) throw new Error("nothing to take out");
  const { browser, context } = await attach();
  try {
    const domains = [...new Set(logins.flatMap((l) => l.domains ?? []))].filter((d) => /^[a-z0-9.-]+$/.test(d));
    const origins = new Set(logins.flatMap(l => [`https://${l.site}`, ...l.origins ?? []]));
    const belongs = page => inDomains(hostOf(page.url()), domains);
    // Keep a tab alive even if the inherited session is the last window.
    const page = context.pages().find(p => !belongs(p)) ?? await context.newPage();
    for (const tab of context.pages().filter(belongs)) {
      origins.add(new URL(tab.url()).origin);
      await tab.close();
    }
    // A site may create storage even when only cookies arrived from the Mac.
    const cdp = await context.newCDPSession(page);
    for (const origin of origins) {
      await cdp.send("Storage.clearDataForOrigin", { origin, storageTypes: "local_storage,indexeddb,cache_storage,service_workers" });
    }
    for (const d of domains) await context.clearCookies({ domain: new RegExp(`(^|\\.)${escape(d)}$`) });
    await new Promise((resolve) => setTimeout(resolve, FLUSH_MS));
    if (context.pages().some(belongs) || (await context.cookies()).some(c => inDomains(c.domain.replace(/^\./, ""), domains)))
      throw new Error("The browser still has a saved session.");
    console.log(`Signed out of ${logins.map((l) => l.site).join(", ")}`);
  } finally {
    await browser.close().catch(() => undefined);
  }
}

try {
  const op = process.argv[2];
  if (op === "open") await open(await input());
  else if (op === "check") await check(await input());
  else if (op === "forget") await forget(await input());
  else throw new Error("usage: egg-login.mjs open | check | forget");
} catch (cause) {
  console.error(`egg-login: ${String(cause?.message ?? cause).split("\n")[0]}`);
  process.exit(1);
}
