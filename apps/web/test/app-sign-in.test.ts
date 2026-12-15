import type { LoginsView } from "@egg/schema";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";
import { createServer } from "vite";
import { expect, it } from "vitest";

it("confirms website sign-in in the same dialog and marks the app in Apps and setup", async ({ skip }) => {
  const browser = await chromium.launch({ channel: "chrome" }).catch((e: Error) => {
    if (!/executable doesn't exist|distribution .* is not found/i.test(e.message)) throw e;
    return null;
  });
  if (!browser) return skip();
  const root = fileURLToPath(new URL("../", import.meta.url));
  const fixture = "test/fixtures/app-sign-in.html";
  const server = await createServer({ root, configFile: false, optimizeDeps: { entries: [fixture] }, server: { host: "127.0.0.1", port: 0, hmr: false } });
  try {
    await server.listen(0);
    const tab = await browser.newPage({ viewport: { width: 1120, height: 680 } });
    tab.setDefaultTimeout(6000);
    const logins: LoginsView = { cloud: true, logins: [], open: null, failed: null };
    const site = "mail.google.com";
    let saves = 0;
    await tab.route("**/api/**", route => {
      const req = route.request();
      const path = new URL(req.url()).pathname;
      if (path === "/api/sources") return route.fulfill({ json: { cloud: true, own: false, sources: [] } });
      if (path === "/api/connections") return route.fulfill({ json: { cloud: true, connections: [] } });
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

    await tab.goto(server.resolvedUrls!.local[0] + fixture, { timeout: 30000 });
    const dialog = tab.getByRole("dialog", { name: "Gmail" });
    const button = (name: string) => dialog.getByRole("button", { name, exact: true });
    const confirm = button("I’ve already signed in");
    await tab.getByRole("button", { name: "Gmail Website", exact: true }).click();
    const original = await dialog.elementHandle();
    await button("Sign in").click();
    await confirm.waitFor();
    expect(await original.evaluate(d => d.matches(":modal"))).toBe(true);
    expect(logins.open).toBe(site);
    await expect.poll(() => dialog.evaluate(d => {
      const r = d.getBoundingClientRect();
      return Math.abs(r.left + r.width / 2 - innerWidth / 2) + Math.abs(r.top + r.height / 2 - innerHeight / 2);
    })).toBeLessThan(1);
    await confirm.click();
    await dialog.getByText("No session found").waitFor();
    expect(await dialog.getByRole("img", { name: "Connected" }).count()).toBe(0);
    await button("Sign in").click();
    await confirm.click();
    await dialog.getByRole("img", { name: "Connected" }).waitFor();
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
    await button("Sign in again").click();
    await tab.setViewportSize({ width: 360, height: 600 });
    await confirm.waitFor();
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
  } finally {
    await browser.close();
    await server.close();
  }
});
