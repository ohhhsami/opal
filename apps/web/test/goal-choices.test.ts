import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";
import { createServer } from "vite";
import { expect, it } from "vitest";

it("sends typed answers and selected options from waiting work in a small panel", async ({ skip }) => {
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
    const submitted: string[] = [];
    await tab.route("**/api/requests/ingredients/goal", async route => {
      submitted.push(route.request().postDataJSON().text);
      await route.fulfill({ json: { started: submitted.length > 1 } });
    });
    await tab.goto(`http://127.0.0.1:${address.port}/test/fixtures/goal-choices.html`);
    const chip = tab.getByRole("listitem", { name: /Ingredients layout/ });
    await chip.click();
    const other = tab.getByRole("textbox", { name: "Other" });
    await other.waitFor();
    await expect.poll(() => other.evaluate(el => {
      const bounds = el.getBoundingClientRect();
      return document.elementFromPoint(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2) === el;
    })).toBe(true);
    const send = tab.getByRole("button", { name: "Send", exact: true });
    expect(await send.innerText()).toBe("Send");
    expect(await send.isDisabled()).toBe(true);
    const words = "Group ingredients by aisle.";
    await other.fill(words);
    await other.press("Enter");
    await expect.poll(() => submitted.length).toBe(1);
    expect(await other.inputValue()).toBe(words);
    await send.click();
    await other.waitFor({ state: "hidden" });
    await chip.click();
    const suggestion = tab.getByRole("button", { name: /Filter by branch/ });
    const suggestedWords = await suggestion.innerText();
    await suggestion.click();
    expect(await suggestion.getAttribute("aria-pressed")).toBe("true");
    expect(submitted).toEqual([words, words]);
    await send.click();
    await other.waitFor({ state: "hidden" });
    expect(submitted).toEqual([words, words, suggestedWords]);

    await tab.getByRole("listitem", { name: /Meal overview polish/ }).click();
    const panel = tab.getByRole("region", { name: "Meal overview polish" });
    for (const selector of [".work-panel-state", ".work-said"]) {
      const fits = await panel.locator(selector).evaluate(el =>
        el.scrollHeight <= el.clientHeight + 1 && el.scrollWidth <= el.clientWidth + 1);
      expect(fits, selector).toBe(true);
    }
    const retry = panel.getByRole("button", { name: "Retry automatically" });
    await retry.scrollIntoViewIfNeeded();
    await retry.click({ trial: true });

    await tab.route("**/api/runs/meal-plan/log", route => route.fulfill({ json: { steps: [], text: "", thinking: false } }));
    const answers: unknown[] = [];
    await tab.route("**/api/answer", async route => {
      answers.push(route.request().postDataJSON());
      await route.fulfill({ json: { ok: true } });
    });
    await panel.getByRole("button", { name: "Close" }).click();
    await tab.getByRole("listitem", { name: /Plan meals/ }).click();
    expect(await send.isDisabled()).toBe(true);
    await tab.getByRole("button", { name: "Breakfast" }).click();
    await tab.getByRole("button", { name: "Dinner" }).click();
    await other.fill("Snacks");
    expect(answers).toEqual([]);
    await send.click();
    await expect.poll(() => answers).toEqual([{ askId: "meals", option: ["Breakfast", "Dinner", "Snacks"] }]);
  } finally {
    await browser.close();
    await server.close();
  }
});
