import { fileURLToPath } from "node:url";
import { chromium, type Route } from "playwright-core";
import { createServer } from "vite";
import { expect, it } from "vitest";

it("opens Published from a swipe while the first or next gallery request is still pending", async ({ skip }) => {
  const browser = await chromium.launch({ channel: process.env.PLAYWRIGHT_BROWSERS_PATH ? undefined : "chrome" }).catch((error: Error) => {
    if (!/executable doesn't exist|distribution .* is not found/i.test(error.message)) throw error;
    return null;
  });
  if (!browser) return skip();
  const root = fileURLToPath(new URL("../", import.meta.url));
  const server = await createServer({ root, configFile: false, server: { host: "127.0.0.1", port: 0, hmr: false } });
  try {
    await server.listen(0);
    const address = server.httpServer!.address();
    if (!address || typeof address === "string") throw new Error("Missing fixture address");
    const page = await browser.newPage({ reducedMotion: "reduce" });
    page.setDefaultTimeout(5000);
    const requests: Route[] = [];
    const now = Date.now();
    await page.clock.setFixedTime(now);
    await page.route("**/api/published", route => { requests.push(route); });
    await page.route("**/api/personal?**", route => route.fulfill({ json: { rows: [], pins: [], hasCreations: true } }));
    await page.goto(`http://127.0.0.1:${address.port}/test/fixtures/public-swipe.html`);
    await expect.poll(() => requests.length).toBe(1);
    await page.locator('.app[data-version="1"]').waitFor();
    const swipe = () => page.locator(".app").dispatchEvent("wheel", { deltaX: -90, bubbles: true });
    const published = page.getByRole("heading", { name: "Published" });
    const back = async () => {
      await page.keyboard.press("Escape");
      await published.waitFor({ state: "detached" });
      await page.waitForTimeout(220); // Let the wheel gesture end before the next swipe.
    };
    await swipe();
    await published.waitFor();
    const shelf = { account: { id: "owner", name: "Owner" }, network: "https://opal.test", hasCreations: true, mine: [], candidates: [] };
    await requests[0]!.fulfill({ json: shelf });
    await page.getByText("Nothing online").waitFor();
    await back();
    await swipe();
    await page.getByText("Nothing online").waitFor();
    expect(requests.length).toBe(1);
    await back();
    await page.clock.setFixedTime(now + 21_000);
    await swipe();
    await page.getByText("Nothing online").waitFor();
    await expect.poll(() => requests.length).toBe(2);
    await back();
    await swipe();
    await published.waitFor();
    expect(requests.length).toBe(2);
    await requests[1]!.fulfill({ json: { ...shelf, account: null } });
    await page.getByRole("button", { name: "Sign in" }).waitFor();
  } finally {
    await browser.close();
    await server.close();
  }
}, 60_000);
