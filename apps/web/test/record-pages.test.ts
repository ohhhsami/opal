import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";
import { createServer } from "vite";
import { expect, it } from "vitest";

it("turns a long record without clipping wrapped text, list numbering or links, and fits again on resize", async ({ skip }) => {
  const browser = await chromium.launch({ channel: "chrome", headless: true }).catch((error: Error) => {
    if (!/executable doesn't exist|distribution .* is not found/i.test(error.message)) throw error;
    return null;
  });
  if (!browser) return skip();
  const root = fileURLToPath(new URL("../", import.meta.url));
  const server = await createServer({ root, configFile: false, server: { host: "127.0.0.1", port: 0, hmr: false } });
  try {
    await server.listen(0);
    const address = server.httpServer!.address();
    if (typeof address !== "object" || !address) throw new Error("Could not start the fixture server");
    const tab = await browser.newPage();
    await tab.goto(`http://127.0.0.1:${address.port}/test/fixtures/record-pages.html`);
    const nav = tab.getByRole("navigation", { name: "Record pages" });
    await nav.waitFor();
    const status = nav.getByRole("status");
    const [first, count] = (await status.innerText()).split("/").map(Number);
    expect(first).toBe(1);
    expect(count).toBeGreaterThan(2);
    const next = nav.getByRole("button", { name: "Next" });
    const back = nav.getByRole("button", { name: "Back" });
    expect(await back.isDisabled()).toBe(true);

    const readLines = new Set<number>();
    for (let page = 1; page <= count!; page++) {
      const seen = await tab.locator(".egg-record-page-window").evaluate((el) => {
        const pane = el.getBoundingClientRect();
        const range = document.createRange();
        range.selectNodeContents(el.querySelector("#long")!);
        const lines = [...range.getClientRects()];
        const visible = lines.flatMap((line, index) => (
          line.left >= pane.left - 1 && line.right <= pane.right + 1 && line.top >= pane.top - 1 && line.bottom <= pane.bottom + 1 ? [index] : []
        ));
        return { visible, total: lines.length, scroll: el.scrollTop, footer: el.nextElementSibling!.getBoundingClientRect().bottom, bottom: el.closest(".fixture")!.getBoundingClientRect().bottom };
      });
      seen.visible.forEach((line) => readLines.add(line));
      expect(seen.scroll).toBe(0);
      expect(seen.footer).toBeLessThanOrEqual(seen.bottom);
      if (page < count!) await next.click();
      else expect(readLines.size).toBe(seen.total);
    }
    expect(await next.isDisabled()).toBe(true);
    expect(await tab.locator("ol").getAttribute("start")).toBe("3");
    expect(await tab.locator("#last-item").evaluate((el) => el.parentElement!.lastElementChild === el)).toBe(true);
    await tab.getByRole("link", { name: "Composition tables" }).click();
    expect(new URL(tab.url()).hash).toBe("#source");
    await back.click();
    expect((await status.innerText()).split("/").map(Number)[0]).toBe(count! - 1);
    await tab.getByRole("link", { name: "Composition tables" }).evaluate((el) => {
      const word = document.createRange();
      word.selectNodeContents(el);
      el.dispatchEvent(new CustomEvent("egg:show-in-reader", { bubbles: true, cancelable: true, detail: word }));
    });
    await expect.poll(async () => (await status.innerText()).split("/").map(Number)[0]).toBe(count);
    await tab.locator(".fixture").evaluate((el) => { (el as HTMLElement).style.height = "2200px"; });
    await nav.waitFor({ state: "hidden" });

    await tab.goto(`http://127.0.0.1:${address.port}/test/fixtures/record-drawer.html`);
    await tab.getByRole("button", { name: "Full recipe" }).click();
    const drawer = tab.getByRole("dialog", { name: "Full recipe" });
    const drawerStatus = drawer.getByRole("status");
    await drawer.getByRole("button", { name: "Next" }).click();
    const [, wideCount] = (await drawerStatus.innerText()).split("/").map(Number);
    await tab.locator(".fixture").evaluate((el) => { (el as HTMLElement).style.height = "250px"; });
    await expect.poll(async () => Number((await drawerStatus.innerText({ timeout: 1000 })).split("/")[1])).toBeGreaterThan(wideCount!);
    expect((await drawerStatus.innerText()).split("/").map(Number)[0]).toBe(2);
    await drawer.getByRole("button", { name: "Close", exact: true }).click();
    await tab.locator(".egg-page[data-folded]").waitFor();
  } finally {
    await browser.close();
    await server.close();
  }
}, 30000);
