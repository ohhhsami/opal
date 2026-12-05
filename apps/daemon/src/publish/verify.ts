// Exercise the sealed package inside its visitor frame. Each candidate has its own visitor data.
import { isDeepStrictEqual } from "node:util";
import type { Site, VisitorCheck } from "@egg/schema";
import { chromium } from "playwright-core";

export async function verifyCandidate(url: string, site: Site, check?: VisitorCheck): Promise<void> {
  const browser = await chromium.launch({ channel: "chrome", headless: true }).catch(() => chromium.launch({ headless: true }));
  try {
    const page = await browser.newPage();
    page.setDefaultTimeout(10_000);
    // Verification uses a clean visitor session. Third-party mutations must use a separate test destination.
    await page.route("**/*", route => {
      const req = route.request();
      if (!["GET", "HEAD", "OPTIONS"].includes(req.method()) && req.url() !== new URL(`/s/${site.id}/candidate-store/${site.revision}`, url).href) return route.abort();
      return route.continue();
    });
    const failures: string[] = [];
    page.on("pageerror", e => failures.push(e.message));
    page.on("response", r => { if (r.status() >= 400 && r.url().startsWith(new URL(url).origin + "/")) failures.push(`${r.status()} ${r.url()}`); });
    const res = await page.goto(url, { waitUntil: "load" });
    if (!res?.ok()) throw new Error("The candidate frame could not open");
    const frame = page.frameLocator("iframe.site");
    const body = frame.locator("body");
    await body.waitFor({ state: "attached" });
    await body.evaluate(async () => {
      const bridge = (window as unknown as { egg?: { ready: Promise<unknown> } }).egg;
      if (!bridge) throw new Error("The visitor bridge failed to load");
      await bridge.ready;
    }, undefined, { timeout: 10_000 });
    if (check) {
      for (const [selector, value] of Object.entries(check.fill)) await frame.locator(selector).fill(value);
      await frame.locator(check.click).click();
      const store = new URL(`/s/${site.id}/candidate-store/${site.revision}`, url).href;
      let matched = false;
      for (let i = 0; i < 30; i++) {
        const result = await page.request.post(store, { data: { op: "get", key: check.stored.key } });
        if (result.ok() && isDeepStrictEqual(await result.json(), check.stored.value)) { matched = true; break; }
        await new Promise(resolve => setTimeout(resolve, 100));
      }
      if (!matched) throw new Error("The visitor action did not save the expected record");
    } else if (await frame.locator("form").count()) throw new Error("Add a visitor submission check to egg.site.json");
    if (failures.length) throw new Error(failures[0]);
  } finally { await browser.close(); }
}
