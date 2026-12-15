#!/usr/bin/env node
// Puts a session the owner saved into the machine's browser, or takes it out again (plan/47-logins.md). The worker
// runs it for a task using a saved site, and hands it the session on its input: never on the command line, in
// a file or in a log. It prints the site and how many cookies, never their values.
//   egg-login.mjs open     {site, path?, session: {cookies, origins}}   adds them, opens the site. Exit 3: a sign-in challenge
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

async function open({ site, path, session }) {
  if (!/^[a-z0-9.-]+$/.test(site ?? "") || !Array.isArray(session?.cookies)) throw new Error("the session that arrived is not whole");
  const target = new URL(`https://${site}`);
  if (path) target.pathname = path;
  const { browser, context } = await attach();
  try {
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
    const page = await context.newPage();
    const response = await page.goto(target.href, { waitUntil: "domcontentloaded", timeout: 30_000 });
    await page.waitForTimeout(1500);
    const accountPath = path?.split("/").slice(0, 4).join("/");
    const sameAccount = url => url.origin === target.origin &&
      (url.pathname === accountPath || url.pathname.startsWith(accountPath + "/")) &&
      (!url.searchParams.get("authuser") || url.searchParams.get("authuser") === "0");
    // A valid Google session can pass through Accounts during a client redirect.
    if (path) await page.waitForURL(sameAccount, { waitUntil: "domcontentloaded", timeout: 4_000 }).catch(() => undefined);
    await page.bringToFront().catch(() => undefined);
    // Only a sign-in challenge signals expiry. A slow page cannot invalidate a saved session.
    const destination = new URL(page.url());
    const googleChallenge = site.endsWith(".google.com") && destination.hostname === "accounts.google.com" &&
      (path || /^\/(?:ServiceLogin|AccountChooser|v\d+\/signin|signin)(?:\/|$)/i.test(destination.pathname));
    if (googleChallenge || await passwordShown(page)) {
      console.error(googleChallenge ? "Google is asking for sign-in." : `${site} shows a password field: the saved session ran out.`);
      await page.close().catch(() => undefined);
      process.exitCode = SIGNED_OUT;
      return;
    }
    if (!response?.ok()) throw new Error("The website did not load.");
    // Google can also return a public product page or open a different account.
    // Neither is a successful session restore or proof that the sign-in expired.
    if (path && !sameAccount(new URL(page.url()))) {
      await page.close().catch(() => undefined);
      throw new Error(`Could not verify the saved account at ${site}.`);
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
  else if (op === "forget") await forget(await input());
  else throw new Error("usage: egg-login.mjs open | forget");
} catch (cause) {
  console.error(`egg-login: ${String(cause?.message ?? cause).split("\n")[0]}`);
  process.exit(1);
}
