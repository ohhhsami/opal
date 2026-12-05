// Draw the exact revision being returned by the tool, even if another write has replaced its draft.
import type { CreatureDoc } from "@egg/schema";
import { chromium } from "playwright-core";

export async function creatureReview(base: string, doc: CreatureDoc): Promise<Buffer> {
  const browser = await chromium.launch({ channel: "chrome", headless: true }).catch(() => chromium.launch({ headless: true }));
  try {
    const page = await browser.newPage({ viewport: { width: 960, height: 320 } });
    await page.route(base + "/creature-review.json", route => route.fulfill({ json: doc }));
    await page.goto(base + "/creature-review.html", { waitUntil: "domcontentloaded", timeout: 15_000 });
    const sheet = page.locator("body[data-review]");
    await sheet.waitFor({ timeout: 20_000 });
    if (await sheet.getAttribute("data-review") !== "ready") throw new Error("Could not draw the creature");
    return await sheet.screenshot({ type: "png" });
  } finally { await browser.close(); }
}
