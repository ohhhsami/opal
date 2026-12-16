import { personalWebsite, type LoginSession } from "@egg/schema";
import { createHash } from "node:crypto";
import type { Page } from "playwright-core";
import type { OpenChrome } from "./chrome.ts";

// Only the visible Google account control on the verified service page (E9).
// Mail, document contents and other tabs can all contain unrelated addresses.
async function googleAccount(page: Page): Promise<string | undefined> {
  const link = "https://accounts.google.com/SignOutOptions";
  const header = ':is(#gb, [role="banner"])';
  const controls = page.locator(`${header} a[href="${link}"]:visible, ${header} a[href^="${link}?"]:visible`);
  await controls.first().waitFor({ state: "visible", timeout: 4_000 });
  const labels = await controls.evaluateAll(links => links.flatMap(a => [a.getAttribute("aria-label"), a.getAttribute("title")]));
  const accounts = new Set<string>();
  for (const label of labels) {
    for (const match of (label ?? "").matchAll(/(?:^|[\s(])([a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,})(?=$|[\s)])/gi))
      accounts.add(match[1].trim().toLowerCase());
  }
  if (accounts.size === 1) return createHash("sha256").update([...accounts][0]).digest("hex");
}

function otherAccount(url: URL, site: string): boolean {
  if (url.origin !== "https://" + site) return false;
  const slot = /\/u\/(\d+)(?:\/|$)/.exec(url.pathname)?.[1];
  return (!!slot && slot !== "0") || url.searchParams.getAll("authuser").some(account => account !== "0");
}

/** A provider cookie or a restored tab alone cannot establish a Google sign-in.
 * Check the same app and account the helper will open, after Chrome closes (E9). */
export async function verifyGoogleApp(chrome: OpenChrome, site: string, path: string, session: LoginSession): Promise<string | undefined> {
  const name = personalWebsite(site)?.name ?? site;
  const unknown = new Error(`Could not verify ${name}. Try again.`);
  const wrong = new Error(`Use the first Google account in Opal’s browser for ${name}.`);
  const signIn = new Error(`Finish signing in to ${name} in Opal’s browser before saving.`);
  const origin = "https://" + site;
  const slot = path.split("/").slice(0, 4).join("/");
  const target = (url: URL) => url.origin === origin && (url.pathname === slot || url.pathname.startsWith(slot + "/"));
  // Never replace an explicitly chosen second account with the default.
  for (const page of chrome.context.pages()) {
    const url = URL.parse(page.url());
    if (url && otherAccount(url, site)) throw wrong;
  }
  if (!session.cookies.length) throw signIn;
  // Prove the exact export works without the full local profile (E9).
  const isolated = await chrome.browser.newContext({ storageState: session }).catch(() => null);
  if (!isolated) throw unknown;
  try {
    const page = await isolated.newPage().catch(() => null);
    if (!page) throw unknown;
    const response = await page.goto(origin + path, { waitUntil: "domcontentloaded", timeout: 20_000 }).catch(() => null);
    if (!response?.ok()) throw unknown;
    // Client redirects can briefly pass through an account page on the way to the app.
    await page.waitForTimeout(1500);
    await page.waitForURL(target, { waitUntil: "domcontentloaded", timeout: 4_000 }).catch(() => undefined);
    const url = URL.parse(page.url());
    if (!url) throw unknown;
    if (otherAccount(url, site)) throw wrong;
    if (url.origin === "https://accounts.google.com" && /^\/(?:ServiceLogin|AccountChooser|v\d+\/signin|signin)(?:\/|$)/i.test(url.pathname)) throw signIn;
    if (!target(url)) throw unknown;
    for (const frame of page.frames()) {
      const passwords = await frame.locator("input[type=password]:visible").count().catch(() => undefined);
      if (passwords === undefined && !frame.isDetached()) throw unknown;
      if (passwords) throw signIn;
    }
    // Unknown identity still permits an ordinary save, without automatic reuse of a helper's sign-in.
    const account = await googleAccount(page).catch(() => undefined);
    const final = URL.parse(page.url());
    if (!final || !target(final) || otherAccount(final, site)) throw unknown;
    return account;
  } finally { await isolated.close().catch(() => undefined); }
}
