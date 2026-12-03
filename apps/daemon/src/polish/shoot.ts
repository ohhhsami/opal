// Pictures of pages as the owner sees them, for the polish pass (plan/42-polish.md). Chrome on this computer opens the
// app at `?shot=<page id>`, which draws that page alone at the size of a panel, and the panel is pictured.
import { join } from "node:path";

/** The size of a page panel on a laptop screen: the room draws it at most 960 by 820. */
export const SHOT = { width: 960, height: 820, settleMs: 700 } as const;

/** Takes a picture of each page into `dir`, as `<page id>.png`. Returns the pages pictured; one that fails is left out. */
export type Shooter = (base: string, pages: string[], dir: string, signal?: AbortSignal) => Promise<Map<string, string>>;

export const shoot: Shooter = async (base, pages, dir, signal) => {
  const out = new Map<string, string>();
  if (!pages.length) return out;
  const { chromium } = await import("playwright-core");
  const browser = await chromium.launch({ channel: "chrome", headless: true }).catch(() => chromium.launch({ headless: true }));
  const stop = () => void browser.close().catch(() => undefined);
  signal?.addEventListener("abort", stop, { once: true });
  try {
    const context = await browser.newContext({ viewport: { width: SHOT.width + 80, height: SHOT.height + 80 }, deviceScaleFactor: 1, reducedMotion: "reduce" });
    for (const id of pages) {
      if (signal?.aborted) break;
      const page = await context.newPage();
      try {
        await page.goto(`${base}/?shot=${encodeURIComponent(id)}&w=${SHOT.width}&h=${SHOT.height}`, { waitUntil: "domcontentloaded", timeout: 30_000 });
        await page.waitForSelector("html[data-shot]", { timeout: 20_000 });
        if ((await page.getAttribute("html", "data-shot")) !== "ready") continue;
        await page.evaluate(() => document.fonts.ready.then(() => undefined)).catch(() => undefined);
        await page.waitForTimeout(SHOT.settleMs);
        const path = join(dir, `${id}.png`);
        await page.locator(".shot-panel").screenshot({ path, type: "png", animations: "disabled", caret: "hide" });
        out.set(id, path);
      } catch { /* a page that does not draw is not pictured this time */ }
      finally { await page.close().catch(() => undefined); }
    }
    return out;
  } finally {
    signal?.removeEventListener("abort", stop);
    stop();
  }
};
