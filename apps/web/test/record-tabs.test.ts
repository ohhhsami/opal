import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";
import { createServer } from "vite";
import { expect, it } from "vitest";

// A paged record whose body holds side tabs: every tab shows its content, and no switch aborts its view transition
// (a nested surface repeats block ids such as "root", so transition names must be unique per surface).
it("shows each side tab's content in a paged record, with no aborted view transition", async ({ skip }) => {
  const browser = await chromium.launch({ channel: "chrome", headless: true }).catch((error: Error) => {
    if (!/executable doesn't exist|distribution .* is not found/i.test(error.message)) throw error;
    return null;
  });
  if (!browser) return skip();
  const root = fileURLToPath(new URL("../", import.meta.url));
  const server = await createServer({
    root, configFile: false, logLevel: "silent",
    optimizeDeps: { entries: ["test/fixtures/record-tabs.html"] },
    server: { host: "127.0.0.1", port: 0, hmr: false },
  });
  try {
    await server.listen(0);
    const address = server.httpServer!.address();
    if (typeof address !== "object" || !address) throw new Error("Could not start the fixture server");
    const tab = await browser.newPage();
    const problems: string[] = [];
    tab.on("console", (m) => { if (/view-transition|transition/i.test(m.text()) && m.type() !== "log") problems.push(m.text()); });
    tab.on("pageerror", (e) => problems.push(e.message));
    await tab.goto(`http://127.0.0.1:${address.port}/test/fixtures/record-tabs.html`);
    const strip = tab.locator(".egg-tabs-strip");
    await strip.waitFor();

    for (const label of ["Relationships", "Daily life", "Ideas", "Details", "Inner life"]) {
      await strip.getByRole("tab", { name: label }).click();
      await expect.poll(() => tab.locator(".egg-record-page-window").evaluate((el, label) => {
        const pane = el.getBoundingClientRect();
        const first = [...el.querySelectorAll(".egg-tab-body *")].find((n) => n.textContent?.startsWith(`${label} 1.`));
        if (!first) return "missing";
        const box = first.getBoundingClientRect();
        return box.height > 0 && box.top < pane.bottom && box.bottom > pane.top && box.left < pane.right && box.right > pane.left ? "seen" : "hidden";
      }, label)).toBe("seen");
    }

    // A long tab runs over several pages: the strip stays beside it on each, and still answers clicks.
    await strip.getByRole("tab", { name: "Ideas" }).click();
    const nav = tab.getByRole("navigation", { name: "Record pages" });
    const status = nav.getByRole("status");
    await expect.poll(async () => Number((await status.innerText()).split("/")[1])).toBeGreaterThan(2);
    const [start, count] = (await status.innerText()).split("/").map(Number);
    const reachable = () => tab.locator(".egg-record-page-window").evaluate((el) => {
      const pane = el.getBoundingClientRect();
      return [...el.querySelectorAll<HTMLElement>(".egg-tab")].every((t) => {
        const box = t.getBoundingClientRect();
        const inside = box.left >= pane.left - 1 && box.right <= pane.right + 1 && box.top >= pane.top - 1 && box.bottom <= pane.bottom + 1;
        return inside && t.contains(document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2));
      });
    });
    for (let page = start!; page <= count!; page++) {
      await expect.poll(reachable).toBe(true);
      if (page < count!) await nav.getByRole("button", { name: "Next" }).click();
    }
    // Another tab opens at its own first page.
    await strip.getByRole("tab", { name: "Relationships" }).click();
    await expect.poll(async () => Number((await status.innerText()).split("/")[0])).toBe(start);
    expect(problems).toEqual([]);
  } finally {
    await browser.close();
    await server.close();
  }
}, 30000);
