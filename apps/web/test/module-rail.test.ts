import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";
import { createServer } from "vite";
import { expect, it } from "vitest";

it("keeps module pages in Yours while a qualifying view waits for the owner to accept", async ({ skip }) => {
  const browser = await chromium.launch({ channel: process.env.PLAYWRIGHT_BROWSERS_PATH ? undefined : "chrome", headless: true }).catch((error: Error) => {
    if (!/executable doesn't exist|distribution .* is not found/i.test(error.message)) throw error;
    return null;
  });
  if (!browser) return skip();
  const root = fileURLToPath(new URL("../", import.meta.url));
  const server = await createServer({ root, configFile: false, server: { host: "127.0.0.1", port: 0, hmr: false } });
  try {
    await server.listen(0);
    const address = server.httpServer!.address();
    if (!address || typeof address === "string") throw new Error("Could not start the fixture server");
    const tab = await browser.newPage();
    let rows: { kind: string }[] = [];
    let pins: string[] = [], declinedViews: string[] = [];
    await tab.route("**/api/proposals/pr_calendar",route=>{
      if (route.request().postDataJSON().accept) pins=["calendar"];
      return route.fulfill({json:{}});
    });
    await tab.route("**/api/personal/pin", route => {
      const { place, on } = route.request().postDataJSON();
      pins = on ? [place] : [];
      declinedViews = on ? [] : [place];
      return route.fulfill({ json: {} });
    });
    await tab.route("**/api/personal?**", route => route.fulfill({ json: {
      workspace: "test", rows, folders: [], hasItems: true, pins, declinedViews, bindings: {},
    } }));
    await tab.route("**/api/use", route => route.fulfill({ json: {} }));
    await tab.goto(`http://127.0.0.1:${address.port}/test/fixtures/module-rail.html`);
    const rail = tab.getByRole("navigation", { name: "Pages" });
    const link = (name: string) => rail.getByRole("button", { name, exact: true });
    await tab.locator('output[data-version="1"]').waitFor();
    for (const name of ["Travel", "Travel overview", "Hotels", "Journal"]) expect(await link(name).count()).toBe(1);
    for (const name of ["Calendar", "Curios", "Folders", "All views", "Fewer views"]) expect(await link(name).count()).toBe(0);
    rows = [{ kind: "calendar" }];
    await tab.evaluate(() => window.dispatchEvent(new Event("refresh-fixture")));
    await tab.locator('output[data-version="2"]').waitFor();
    expect(await link("Workspace shortcuts").count()).toBe(0);
    expect(await tab.getByRole("button", {name:"Waiting for you"}).count()).toBe(0);
    await tab.evaluate(() => window.dispatchEvent(new Event("fixture-approval")));
    const approval = tab.getByRole("alertdialog", {name:"Add Calendar to your rail"});
    await approval.getByRole("button", {name:"Accept",exact:true}).click();
    await link("Workspace shortcuts").waitFor();
    expect(await tab.locator("output").textContent()).toBe("Home");
    await rail.hover();
    await link("Calendar").click();
    await expect.poll(() => tab.locator("output").textContent()).toBe("calendar");
    const motion = () => tab.evaluate(() => document.getAnimations().filter(a => a instanceof CSSAnimation)
      .map(a => (a as CSSAnimation).animationName));
    await expect.poll(motion).toContain("workspace-enter");
    await expect.poll(motion).toContain("workspace-leave");
    await rail.hover();
    await link("Mission Control").click();
    await tab.locator(".home-scroll[data-away]").waitFor();
    await expect.poll(() => tab.evaluate(() => document.documentElement.matches(":active-view-transition-type(workspace-up)"))).toBe(true);
    await tab.emulateMedia({reducedMotion:"reduce"});
    await tab.evaluate(() => document.activeViewTransition?.finished);
    await rail.hover();
    await link("Calendar").focus();
    await tab.keyboard.press("Enter");
    await expect.poll(() => tab.locator("output").textContent()).toBe("calendar");
    expect(await motion()).not.toContain("workspace-enter");
    expect(await rail.locator(".rail-shortcuts").evaluate(el => getComputedStyle(el).gridTemplateColumns.split(" ").length)).toBe(3);
    await tab.mouse.click(1000,650);
    await link("Calendar shortcuts").waitFor();
    await rail.hover();
    await link("Travel").click();
    expect(await tab.locator("output").textContent()).toBe("trip");
    rows = [];
    await tab.evaluate(() => window.dispatchEvent(new Event("refresh-fixture")));
    await rail.hover();
    await link("Unpin Calendar").click();
    await link("Calendar").waitFor({ state: "detached" });
    await link("Hotels").click();
    expect(await tab.locator("output").textContent()).toBe("hotels");
  } finally {
    await browser.close();
    await server.close();
  }
}, 60_000);
