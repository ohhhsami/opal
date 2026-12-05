import { fileURLToPath } from "node:url";
import { chromium, type Route } from "playwright-core";
import { createServer } from "vite";
import { expect, it } from "vitest";

it("shows a failed publish beside the button and the confirmed address on retry", async ({ skip }) => {
  const browser = await chromium.launch({ channel: "chrome" }).catch((error: Error) => {
    if (!/executable doesn't exist|distribution .* is not found/i.test(error.message)) throw error;
    return null;
  });
  if (!browser) return skip();
  const root = fileURLToPath(new URL("../", import.meta.url));
  const server = await createServer({ root, configFile: false, server: { host: "127.0.0.1", port: 0, hmr: false } });
  try {
    await server.listen(0);
    const address = server.httpServer!.address();
    if (!address || typeof address !== "object") throw new Error("Missing fixture address");
    const tab = await browser.newPage();
    tab.setDefaultTimeout(5000);
    const account = { id: "owner", name: "Owner" };
    const shelf = { network: "https://opal.test", account, candidates: [], mine: [], hasCreations: true };
    const site = { id: "abcdefghijklmnop", source: "page:p_board", title: "Board", owner: account,
      url: shelf.network + "/s/abcdefghijklmnop", visibility: "public", editors: [] };
    let post: Route | undefined;
    let listing: Route | undefined;
    let reads = 0;
    await tab.route("**/api/published", async route => {
      if (route.request().method() === "POST") post = route;
      else if (++reads === 1) await route.fulfill({ json: shelf });
      else if (reads === 2) listing = route;
      else await route.fulfill({ json: { ...shelf, mineUnavailable: true } });
    });
    await tab.goto(`http://127.0.0.1:${address.port}/test/fixtures/share.html`);
    const share = tab.getByRole("dialog", { name: "Share" });
    const button = share.getByRole("button", { name: "Publish", exact: true });
    await share.getByRole("button", { name: "Public", exact: true }).click();
    await button.click();
    expect(await share.getByRole("button", { name: "Publishing…" }).isDisabled()).toBe(true);
    await expect.poll(() => !!post).toBe(true);
    await post!.fulfill({ status: 409, json: { error: "Upload incomplete" } });
    await share.getByRole("alert").waitFor();
    expect(await share.getByRole("alert").innerText()).toBe("Upload incomplete");
    post = undefined;
    const stale = tab.evaluate("import('/src/views/published/store.ts').then(m => m.refresh())");
    await expect.poll(() => !!listing).toBe(true);
    await button.click();
    await expect.poll(() => !!post).toBe(true);
    expect(post!.request().postDataJSON()).toEqual({ source: site.source, title: site.title, visibility: "public" });
    await post!.fulfill({ json: site });
    await share.getByRole("img", { name: "Code for the address" }).waitFor();
    await listing!.fulfill({ json: shelf });
    await stale;
    expect(await share.getByText("opal.test/s/abcdefghijklmnop").isVisible()).toBe(true);
    expect(await share.getByRole("alert").count()).toBe(0);
    expect(reads).toBe(2);
    await tab.evaluate("import('/src/views/published/store.ts').then(m => m.refresh())");
    expect(await share.getByText("opal.test/s/abcdefghijklmnop").isVisible()).toBe(true);
  } finally {
    await server.close();
    await browser.close();
  }
});
