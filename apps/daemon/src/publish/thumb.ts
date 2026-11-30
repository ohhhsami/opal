// A picture of a published thing as it looks when opened: the world shows it where the thing stands (plan/35-world.md),
// and Published shows it on the thing's tile.
// Chrome on this computer opens the thing's own files at their address and the picture goes up beside them.
import type { Site } from "@egg/schema";
import type { Services } from "../services.ts";

export const THUMB = { width: 1280, height: 800, scale: 0.5, quality: 82, settleMs: 1400 } as const;

/** Opens an address and returns a JPEG of it. */
export async function snap(url: string, signal?: AbortSignal): Promise<Buffer> {
  const { chromium } = await import("playwright-core");
  const browser = await chromium.launch({ channel: "chrome", headless: true }).catch(() => chromium.launch({ headless: true }));
  const stop = () => void browser.close().catch(() => undefined);
  signal?.addEventListener("abort", stop, { once: true });
  try {
    const page = await browser.newPage({ viewport: { width: THUMB.width, height: THUMB.height }, deviceScaleFactor: THUMB.scale });
    // A site that never goes quiet (a game, a stream) is still pictured: as far as it got.
    await page.goto(url, { waitUntil: "networkidle", timeout: 25_000 }).catch(() => undefined);
    await page.evaluate(() => document.fonts.ready.then(() => undefined)).catch(() => undefined);
    await page.waitForTimeout(THUMB.settleMs);
    return await page.screenshot({ type: "jpeg", quality: THUMB.quality, animations: "disabled", caret: "hide" });
  } finally {
    signal?.removeEventListener("abort", stop);
    stop();
  }
}

/** Where a thing's own first page is, outside the frame. */
export const faceOf = (s: Services, site: Pick<Site, "id" | "kind">): string => `${s.network.url}/s/${site.id}/~/${site.kind === "document" ? "document.html" : ""}`;

const busy = new Set<string>();
/**
 * Takes the picture and sends it up. Never in the way of publishing: it runs after, and a failure only means the
 * world draws the thing's name instead. One at a time per thing.
 */
export async function picture(s: Services, site: Pick<Site, "id" | "kind">): Promise<boolean> {
  const take = s.network.snap;
  if (!take || busy.has(site.id)) return false;
  busy.add(site.id);
  try {
    await s.network.putThumb(site.id, await take(faceOf(s, site)));
    return true;
  } catch {
    return false;
  } finally {
    busy.delete(site.id);
  }
}

const tried = new Set<string>();
/** Things put online before pictures were taken get theirs the first time the owner's list is read. Private ones too: Published shows every one by its picture. */
export function pictureMissing(s: Services, sites: Site[]): void {
  const todo = sites.filter((x) => !x.thumb && !tried.has(x.id)).slice(0, 4);
  for (const site of todo) tried.add(site.id);
  void (async () => { for (const site of todo) await picture(s, site); })();
}
