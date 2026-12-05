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
    const submitted: (string | undefined)[] = [];
    await tab.route("**/api/requests/ingredients/goal", async route => {
      submitted.push(route.request().postDataJSON().text);
      await route.fulfill({ json: { started: submitted.length > 1 } });
    });
    await tab.goto(`http://127.0.0.1:${address.port}/test/fixtures/goal-choices.html`);
    const chip = tab.getByRole("listitem", { name: /Ingredients layout/ });
    await chip.click();
    const request = tab.getByRole("region", { name: "Ingredients layout" });
    const goal = request.getByRole("textbox", { name: "Goal", exact: true });
    expect(await request.getByText("The Ingredients table is ready.", { exact: true }).isVisible()).toBe(true);
    expect(await goal.count()).toBe(0);
    expect(await request.getByText("Current goal", { exact: true }).isVisible()).toBe(true);
    expect(await request.getByText("Outcome of last attempt").isVisible()).toBe(true);
    const choices = request.getByRole("group", { name: "Goal for the next attempt" });
    expect(await choices.getByRole("radio", { name: "Keep current goal" }).isChecked()).toBe(true);
    const custom = choices.getByRole("textbox", { name: "New goal" });
    const replace = request.getByRole("button", { name: "Replace goal and retry" });
    const suggestions = choices.locator("label");
    expect(await suggestions.count()).toBe(4);
    // Every offered goal is shown together before scrolling on a phone.
    const visible = () => suggestions.evaluateAll(rows => rows.every(row => {
      const box = row.getBoundingClientRect();
      return [box.top + 3, box.bottom - 3].every(y => row.contains(document.elementFromPoint(box.left + box.width / 2, y)));
    }));
    await expect.poll(visible).toBe(true);
    await tab.setViewportSize({ width: 320, height: 440 });
    for (const row of await suggestions.all()) await row.click({ trial: true });
    await tab.setViewportSize({ width: 390, height: 650 });
    const words = "Group ingredients by aisle.";
    await custom.fill(words);
    await custom.press("Enter");
    await expect.poll(() => submitted.length).toBe(1);
    expect(await custom.inputValue()).toBe(words);
    await replace.click();
    await custom.waitFor({ state: "hidden" });
    await chip.click();
    await request.getByRole("button", { name: "Edit goal" }).click();
    expect(await goal.inputValue()).toContain("Polish the Ingredients page.");
    await goal.fill("Unsaved change");
    await request.getByRole("button", { name: "Cancel" }).click();
    expect(await goal.count()).toBe(0);
    const suggestion = choices.getByRole("radio", { name: /Filter by branch/ });
    const suggestedWords = await suggestion.locator("..").innerText();
    await suggestion.click();
    expect(await suggestion.isChecked()).toBe(true);
    expect(submitted).toEqual([words, words]);
    await replace.click();
    await custom.waitFor({ state: "hidden" });
    expect(submitted).toEqual([words, words, suggestedWords]);

    await chip.click();
    await request.getByRole("button", { name: "Retry current goal" }).click();
    await expect.poll(() => submitted.length).toBe(4);
    expect(submitted[3]).toBeUndefined();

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
    const send = tab.getByRole("button", { name: "Send", exact: true });
    const other = tab.getByRole("textbox", { name: "Other" });
    expect(await send.isDisabled()).toBe(true);
    const expanded = tab.getByRole("region", { name: "Plan meals" });
    const fullHeight = await expanded.evaluate(el => {
      const choices = el.querySelector<HTMLElement>(".choices-options")!;
      return choices.clientHeight > window.innerHeight &&
        choices.scrollHeight <= choices.clientHeight + 1 &&
        el.scrollHeight <= el.clientHeight + 1 &&
        el.getBoundingClientRect().bottom >= el.querySelector(".choices-reply")!.getBoundingClientRect().bottom;
    });
    expect(fullHeight).toBe(true);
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
