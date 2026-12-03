// A website page as Chrome renders it, read behind the scenes: for a page whose words are written by its scripts
// and so are not in its file. No model reads it; the page is loaded and its text taken (plan/02-data-model.md).
import { READ_PAGE, type SeenPage } from "@egg/schema";

/** Reads one page of a website from the daemon's own address, or null when Chrome is not there or the page fails. */
export function siteReader(port: number, host: string): (site: string, file: string) => Promise<SeenPage | null> {
  return async (site, file) => {
    const url = `http://${host}:${port}/api/site/${encodeURIComponent(site)}/${file.split("/").map(encodeURIComponent).join("/")}`;
    let browser: import("playwright-core").Browser | null = null;
    try {
      const { chromium } = await import("playwright-core");
      browser = await chromium.launch({ channel: "chrome", headless: true }).catch(() => chromium.launch({ headless: true }));
      const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
      await page.goto(url, { waitUntil: "networkidle", timeout: 20_000 }).catch(() => undefined);
      const read = await page.evaluate(`(${READ_PAGE})()`) as Omit<SeenPage, "file">;
      return { ...read, file: new URL(url).pathname };
    } catch { return null; } finally { await browser?.close().catch(() => undefined); }
  };
}
