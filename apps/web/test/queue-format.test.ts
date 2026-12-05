import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";
import { createServer } from "vite";
import { expect, it } from "vitest";

it("shows ordered tasks and approval facts without exposing the private handoff", async ({ skip }) => {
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
    if (!address || typeof address !== "object") throw new Error("Missing fixture address");
    const tab = await browser.newPage({ viewport: { width: 390, height: 650 } });
    await tab.goto(`http://127.0.0.1:${address.port}/test/fixtures/queue-format.html`);
    await tab.getByRole("listitem", { name: /Lift history/ }).click();
    await tab.getByRole("region", { name: "Lift history" }).waitFor();
    await expect.poll(() => tab.getByRole("region", { name: "Lift history" }).locator("ol li").allTextContents()).toEqual(["Check the empty table.", "Keep the normal height."]);
    expect(await tab.getByRole("textbox", { name: "Goal" }).count()).toBe(0);
    await tab.getByText("Request details", { exact: true }).click();
    await tab.getByRole("button", { name: "Set a goal" }).click();
    expect(await tab.getByRole("textbox", { name: "Goal" }).inputValue()).toBe("Private implementation instructions.");
    await tab.getByRole("button", { name: "Close", exact: true }).click();
    expect(await tab.locator(".waiting-toast ul li").allTextContents()).toEqual(["The total is $8.50.", "Tax is included."]);
  } finally {
    await browser.close();
    await server.close();
  }
});
