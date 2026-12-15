import { appConnectionFacts, type ConnectionShown, type LoginsView } from "@egg/schema";
import { fileURLToPath } from "node:url";
import { chromium, type Page } from "playwright-core";
import { createServer } from "vite";
import { expect, it } from "vitest";

function snapshot(websites: LoginsView, connections: ConnectionShown[] = []) {
  return { catalog: { cloud: true, own: true, connections }, websites, status: {
    ...appConnectionFacts(connections, websites.logins), revision: Date.now(), catalogChecked: true, sitesChecked: true,
  } };
}

async function withApps(skip: () => void, run: (tab: Page, url: string) => Promise<void>, fixture = "test/fixtures/app-sign-in.html") {
  const browser = await chromium.launch({ channel: "chrome" }).catch((e: Error) => {
    if (!/executable doesn't exist|distribution .* is not found/i.test(e.message)) throw e;
    return null;
  });
  if (!browser) return skip();
  const root = fileURLToPath(new URL("../", import.meta.url));
  const server = await createServer({ root, configFile: false, optimizeDeps: { entries: [fixture] }, server: { host: "127.0.0.1", port: 0, hmr: false } });
  try {
    await server.listen(0);
    const tab = await browser.newPage({ viewport: { width: 1120, height: 680 } });
    tab.setDefaultTimeout(6000);
    await run(tab, server.resolvedUrls!.local[0] + fixture);
  } finally {
    await browser.close();
    await server.close();
  }
}

it("confirms website sign-in in the same dialog and marks the app in Apps and setup", async ({ skip }) => {
  await withApps(skip, async (tab, url) => {
    const logins: LoginsView = { cloud: true, logins: [], open: null, failed: null };
    await tab.addInitScript(() => addEventListener("egg:apps", e => {
      document.documentElement.dataset.voiceApps = (e as CustomEvent<{facts: string}>).detail.facts;
    }));
    const voiceApps = () => tab.evaluate(() => document.documentElement.dataset.voiceApps);
    const site = "mail.google.com";
    let saves = 0;
    await tab.route("**/api/**", route => {
      const req = route.request();
      const path = new URL(req.url()).pathname;
      if (path === "/api/apps/access") return route.fulfill({ json: snapshot(logins) });
      if (path === "/api/connections/catalog") return route.fulfill({ json: { apps: [["Notion", "notes"], ["Todoist", "work"], ["Dropbox", "files"]].map(([name, category]) => ({ slug: name.toLowerCase(), name, category, kind: "link" })) } });
      if (path === "/api/logins/browser") {
        logins.open = req.method() === "POST" ? req.postDataJSON().site : null;
        logins.failed = null;
      }
      if (path === "/api/logins/browser/save") {
        logins.open = null;
        if (++saves === 1) logins.failed = "No session found";
        else logins.logins = [{ site, at: new Date().toISOString(), domains: ["google.com"] }];
      }
      return route.fulfill({ json: logins });
    });

    await tab.goto(url, { timeout: 30000 });
    const dialog = tab.getByRole("dialog", { name: "Gmail" });
    const button = (name: string) => dialog.getByRole("button", { name, exact: true });
    const confirm = button("Save my sign in");
    const checkLabel = async () => {
      await confirm.waitFor();
      const label = dialog.getByText("I’ve already signed in", { exact: true });
      const top = await confirm.evaluate(el => el.getBoundingClientRect().top);
      expect(await label.evaluate(el => el.getBoundingClientRect().bottom)).toBeLessThan(top);
    };
    await tab.getByRole("button", { name: "Gmail Website", exact: true }).click();
    const original = await dialog.elementHandle();
    await button("Sign in").click();
    await checkLabel();
    expect(await original.evaluate(d => d.matches(":modal"))).toBe(true);
    expect(logins.open).toBe(site);
    await expect.poll(() => dialog.evaluate(d => {
      const r = d.getBoundingClientRect();
      return Math.abs(r.left + r.width / 2 - innerWidth / 2) + Math.abs(r.top + r.height / 2 - innerHeight / 2);
    })).toBeLessThan(1);
    await confirm.click();
    await dialog.getByText("No session found").waitFor();
    await expect.poll(voiceApps).toContain("source of truth");
    expect(await voiceApps()).not.toContain("Gmail is connected");
    expect(await dialog.getByRole("img", { name: "Connected" }).count()).toBe(0);
    await button("Sign in").click();
    await confirm.click();
    await dialog.getByRole("img", { name: "Connected" }).waitFor();
    await expect.poll(voiceApps).toContain("Gmail is connected through a saved website sign-in");
    await button("Done").click();
    await tab.getByRole("button", { name: /Connected Gmail/ }).waitFor();
    expect(await tab.locator(".apps-list").evaluate(el => el.scrollTop)).toBe(0);
    await tab.getByRole("button", { name: "Close" }).click();
    const setup = tab.getByRole("group", { name: "Apps" });
    const gmail = setup.getByRole("button", { name: "Connected Gmail" });
    expect(await gmail.innerText()).toBe("Gmail");
    const drive = setup.getByRole("button", { name: "Google Drive" });
    const tick = gmail.getByRole("img", { name: "Connected" }).locator("svg");
    expect(await tick.evaluate(el => {
      const { borderRadius, color, backgroundColor } = getComputedStyle(el);
      return borderRadius === "50%" && color === "rgb(255, 255, 255)" && backgroundColor !== "rgba(0, 0, 0, 0)";
    })).toBe(true);
    expect(await drive.getByRole("img", { name: "Connected" }).count()).toBe(0);
    expect(await setup.getByRole("img", { name: "Connected" }).count()).toBe(1);
    await gmail.click();
    expect(await button("Sign in again").count()).toBe(0);
    await button("Update sign-in").click();
    await tab.setViewportSize({ width: 360, height: 600 });
    await checkLabel();
    await tab.reload({ timeout: 30000 });
    await confirm.waitFor();
    await button("Cancel").click();
    await dialog.getByRole("img", { name: "Connected" }).waitFor();
    expect(logins.open).toBeNull();
    expect(saves).toBe(2);
    await button("Done").click({ trial: true });
    await tab.keyboard.press("Escape");
    await dialog.waitFor({ state: "hidden" });
    await tab.getByRole("button", { name: /Connected Gmail/ }).waitFor();
  });
});

it("shows one saved Calendar and never requests provider setup or suggestions", async ({ skip }) => {
  await withApps(skip, async (tab, url) => {
    const unexpected: string[] = [];
    await tab.route("**/api/**", route => {
      const { pathname } = new URL(route.request().url());
      switch (pathname) {
        case "/api/apps/access": return route.fulfill({ json: snapshot({ cloud: true, logins: [{ site: "calendar.google.com", domains: ["google.com"], at: "A" }], open: null, failed: null }) });
        case "/api/connections/catalog": return route.fulfill({ json: { apps: [] } });
        case "/api/logins": return route.fulfill({ json: { cloud: true, logins: [{ site: "calendar.google.com" }], open: null, failed: null } });
        default: unexpected.push(pathname); return route.abort();
      }
    });
    const button = (name: string) => tab.getByRole("button", { name, exact: true });
    const connected = button("Connected Google Calendar Website");
    const search = tab.getByRole("textbox", { name: "Search" });
    await tab.goto(url, { timeout: 30000 });
    await connected.waitFor();
    expect(await tab.getByText(/Composio/i).count()).toBe(0);
    for (const q of ["Google Calendar", "cal", "google_calendar"]) {
      const loaded = tab.waitForResponse(r => r.url().endsWith("/catalog?q=" + encodeURIComponent(q)));
      await search.fill(q);
      await loaded;
      await connected.waitFor();
      expect(await tab.getByRole("button", { name: /Google Calendar/ }).count()).toBe(1);
    }
    await connected.click();
    await button("Done").click();
    await search.fill("Composio");
    await tab.getByText("No matches").waitFor();
    await button("Close").click();
    await button("Connected Google Calendar").click();
    await tab.getByRole("dialog", { name: "Google Calendar" }).getByRole("img", { name: "Connected" }).waitFor();
    expect(unexpected).toEqual([]);
  });
});

it("opens the sixth approval from Chats and leaves connection to the owner", async ({ skip }) => {
  await withApps(skip, async (tab, url) => {
    const changes: string[] = [];
    let refreshes = 0;
    await tab.route("**/api/**", route => {
      const req = route.request();
      const path = new URL(req.url()).pathname;
      if (path === "/api/apps/access") return route.fulfill({ json: snapshot({ cloud: true, logins: [], open: null, failed: null }) });
      if (path === "/api/setup/requests/refresh") refreshes++;
      else if (req.method() !== "GET") changes.push(req.method() + " " + path);
      return route.fulfill({ json: { cloud: true, connections: [], apps: [], logins: [] } });
    });
    await tab.goto(url, { timeout: 30000 });
    const bell = tab.getByRole("button", { name: "Waiting for you" });
    const card = tab.getByRole("alertdialog", { name: "Connect Notion?" });
    await bell.click();
    await card.getByText("Setup guide").click();
    await card.getByText("Select Notion and choose Connect.").waitFor();
    await card.getByRole("button", { name: "Open Apps" }).click();
    expect(await tab.getByRole("textbox", { name: "Search" }).inputValue()).toBe("Notion");
    expect(await bell.getAttribute("aria-pressed")).toBe("false");
    expect(changes).toEqual([]);
    await tab.getByRole("button", { name: "Close" }).click();
    await expect.poll(() => refreshes).toBe(2);
    await bell.click();
    await card.getByRole("button", { name: "Not now" }).click();
    await card.waitFor({ state: "detached" });
    expect(changes).toEqual(["DELETE /api/setup/requests/b_Notion"]);
    expect(await tab.getByRole("alertdialog").count()).toBe(5);
  }, "test/fixtures/setup-bell.html");
});

it("opens the right helper sign-in and brings back a hidden task to answer it", async ({ skip }) => {
  await withApps(skip, async (tab, url) => {
    const answers: unknown[] = [];
    await tab.route("**/api/**", route => {
      if (route.request().url().endsWith("/api/requests/rq_1/answer")) answers.push(route.request().postDataJSON());
      return route.fulfill({ json: { started: true } });
    });
    await tab.goto(url + "?helpers", { timeout: 30000 });
    const bell = tab.getByRole("button", { name: "Waiting for you" });
    await bell.click();
    const login = tab.getByRole("alertdialog", { name: "ChatGPT sign-in needed" });
    await login.getByText("Pip").waitFor();
    expect(await login.getByText("Not now").count()).toBe(0);
    await login.getByRole("button", { name: "Sign in" }).click();
    await tab.getByText("h_prices codex").waitFor();
    await bell.click();
    await tab.getByRole("alertdialog", { name: "Find a lamp" }).getByRole("button", { name: "Answer" }).click();
    await tab.getByRole("textbox", { name: "Your answer" }).fill("Shop B");
    await tab.getByRole("button", { name: "Send answer" }).click();
    await expect.poll(() => answers).toEqual([{ text: "Shop B" }]);
  }, "test/fixtures/setup-bell.html");
});

it("replaces an expired key in Apps and publishes only the new version to voice", async ({ skip }) => {
  await withApps(skip, async (tab, url) => {
    const app: ConnectionShown = { name: "GitHub", slug: "github", how: "key", state: "again", at: "first" };
    const submissions: object[] = [];
    await tab.addInitScript(() => addEventListener("egg:apps", e => {
      document.documentElement.dataset.voiceApps = (e as CustomEvent<{ facts: string }>).detail.facts;
    }));
    const facts = () => tab.evaluate(() => document.documentElement.dataset.voiceApps);
    await tab.route("**/api/**", route => {
      const req = route.request();
      const path = new URL(req.url()).pathname;
      if (path === "/api/apps/access") return route.fulfill({ json: snapshot({ cloud: true, logins: [], open: null, failed: null }, [app]) });
      if (path === "/api/connections/catalog") return route.fulfill({ json: { apps: [
        { name: app.name, slug: app.slug, category: "work", kind: "key", fields: [{ id: "token", label: "API key" }] },
      ] } });
      if (path === "/api/connections/github" && req.method() === "PUT") {
        submissions.push(req.postDataJSON());
        Object.assign(app, { state: "on", at: "second" });
      }
      return route.fulfill({ json: { connections: [app] } });
    });
    await tab.goto(url, { timeout: 30000 });
    await expect.poll(facts).toContain("GitHub needs a new direct connection");
    await tab.getByRole("button", { name: /GitHub Sign in again/ }).click();
    const dialog = tab.getByRole("dialog", { name: "GitHub" });
    await dialog.getByLabel("API key").fill("fixture-secret");
    await dialog.getByRole("button", { name: "Connect", exact: true }).click();
    await dialog.getByRole("img", { name: "Connected" }).waitFor();
    expect(submissions).toEqual([{ fields: { token: "fixture-secret" } }]);
    await expect.poll(facts).toContain("Direct version: second");
    expect(await facts()).not.toContain("fixture-secret");
  });
});
