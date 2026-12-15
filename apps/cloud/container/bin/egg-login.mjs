#!/usr/bin/env node
// Puts a session the owner saved into the machine's browser, or takes it out again (plan/47-logins.md). The worker
// runs it after the owner said Once to a login, and hands it the session on its input: never on the command line, in
// a file or in a log. It prints the site and how many cookies, never their values.
//   egg-login.mjs open     {site, session: {cookies, origins}}   adds them, opens the site. Exit 3: it shows a password field
//   egg-login.mjs forget   {logins: [{site, domains, origins}]}  removes their cookies and page storage, closes their tabs
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";

const CDP = process.env.EGG_CDP ?? "http://127.0.0.1:9222";
/** Chromium writes its cookie store to disk every 30 seconds. A removal must be on disk before the workspace is saved. */
const FLUSH_MS = Number(process.env.EGG_COOKIE_FLUSH_MS ?? 31_000);
const SIGNED_OUT = 3;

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
async function attach() {
  const up = await fetch(`${CDP}/json/version`).then((r) => r.ok, () => false);
  if (!up && !process.env.EGG_CDP) execFileSync("/opt/egg/bin/egg-browser", [], { stdio: "ignore", timeout: 30_000 });
  const browser = await playwright().chromium.connectOverCDP(CDP);
  const context = browser.contexts()[0];
  if (!context) throw new Error("the browser has no window");
  return { browser, context };
}

const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const hostOf = (url) => { try { return new URL(url).hostname; } catch { return ""; } };
const inDomains = (host, domains) => domains.some((d) => host === d || host.endsWith(`.${d}`));

async function passwordShown(page) {
  for (const frame of page.frames()) {
    for (const el of await frame.locator('input[type="password"]').all().catch(() => [])) {
      if (await el.isVisible().catch(() => false)) return true;
    }
  }
  return false;
}

async function open({ site, session }) {
  if (!/^[a-z0-9.-]+$/.test(site ?? "") || !Array.isArray(session?.cookies)) throw new Error("the session that arrived is not whole");
  const { browser, context } = await attach();
  try {
    if (session.cookies.length) await context.addCookies(session.cookies);
    // Page storage is set from a page on its own origin.
    for (const { origin, localStorage } of session.origins ?? []) {
      const page = await context.newPage();
      try {
        await page.goto(origin, { waitUntil: "domcontentloaded", timeout: 20_000 });
        await page.evaluate((items) => { for (const { name, value } of items) window.localStorage.setItem(name, value); }, localStorage);
      } catch { /* A page that will not load keeps its storage unset; the cookies are usually enough. */ }
      await page.close().catch(() => undefined);
    }
    const page = await context.newPage();
    const response = await page.goto(`https://${site}`, { waitUntil: "domcontentloaded", timeout: 30_000 });
    if (!response?.ok()) throw new Error("The website did not load.");
    await page.waitForTimeout(1500);
    await page.bringToFront().catch(() => undefined);
    // Only a sign-in challenge signals expiry. A slow page cannot invalidate a saved session.
    const destination = new URL(page.url());
    if (site.endsWith(".google.com") && destination.hostname === "accounts.google.com" &&
        /^\/(?:ServiceLogin|AccountChooser|v\d+\/signin|signin)(?:\/|$)/i.test(destination.pathname)) {
      console.error("Google is asking for sign-in.");
      process.exit(SIGNED_OUT);
    }
    if (await passwordShown(page)) {
      console.error(`${site} shows a password field: the saved session ran out.`);
      process.exit(SIGNED_OUT);
    }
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
    for (const page of context.pages()) if (inDomains(hostOf(page.url()), domains)) await page.close().catch(() => undefined);
    for (const d of domains) await context.clearCookies({ domain: new RegExp(`(^|\\.)${escape(d)}$`) });
    // Chrome clears an origin's storage only from a page's session, not the browser's. Session storage went with the tabs.
    const page = context.pages()[0] ?? await context.newPage();
    const cdp = await context.newCDPSession(page);
    for (const origin of new Set(logins.flatMap((l) => l.origins ?? []))) {
      await cdp.send("Storage.clearDataForOrigin", { origin, storageTypes: "local_storage" });
    }
    await new Promise((resolve) => setTimeout(resolve, FLUSH_MS));
    console.log(`Signed out of ${logins.map((l) => l.site).join(", ")}`);
  } finally {
    await browser.close().catch(() => undefined);
  }
}

try {
  const op = process.argv[2];
  if (op === "open") await open(await input());
  else if (op === "forget") await forget(await input());
  else throw new Error("usage: egg-login.mjs open | forget");
} catch (cause) {
  console.error(`egg-login: ${String(cause?.message ?? cause).split("\n")[0]}`);
  process.exit(1);
}
