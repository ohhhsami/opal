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
  const server = await createServer({ root, configFile: false, optimizeDeps: { entries: ["test/fixtures/goal-choices.html"] }, server: { host: "127.0.0.1", port: 0, hmr: false } });
  try {
    await server.listen(0);
    const address = server.httpServer!.address();
    if (!address || typeof address !== "object") throw new Error("Missing fixture address");
    const tab = await browser.newPage({ viewport: { width: 390, height: 650 } });
    tab.setDefaultTimeout(5000);
    // A cold Vite fixture compiles before load; UI interactions still have the five-second limit.
    tab.setDefaultNavigationTimeout(30000);
    const submitted: (string | undefined)[] = [];
    await tab.route("**/api/requests/ingredients/goal", async route => {
      submitted.push(route.request().postDataJSON().text);
      await route.fulfill({ json: { started: submitted.length > 1 } });
    });
    await tab.goto(`http://127.0.0.1:${address.port}/test/fixtures/goal-choices.html`);
    const held = tab.getByRole("listitem", { name: /Order update/ });
    await held.click();
    const approval = tab.getByRole("region", { name: "Order update" });
    expect(await approval.getByText("Update order total").isVisible()).toBe(true);
    await tab.route("**/api/proposals/order-card", route => route.fulfill({ json: { status: "accepted" } }));
    const decision = tab.waitForRequest("**/api/proposals/order-card");
    await approval.getByRole("button", { name: "Accept", exact: true }).click();
    expect((await decision).postDataJSON()).toEqual({ accept: true });
    await held.click();
    const scheduled = tab.getByRole("listitem", { name: "Shop hours: Opal will try again" });
    await scheduled.click();
    const retryPanel = tab.getByRole("region", { name: "Shop hours" });
    expect(await retryPanel.getByText("Opal will try again", { exact: true }).isVisible()).toBe(true);
    expect(await retryPanel.getByRole("button", { name: "Resume automatic attempts" }).count()).toBe(0);
    await scheduled.click();
    const chip = tab.getByRole("listitem", { name: /Ingredients layout/ });
    await chip.click();
    const request = tab.getByRole("region", { name: "Ingredients layout" });
    const goal = request.getByRole("textbox", { name: "Goal", exact: true });
    expect(await request.getByText("The Ingredients table is ready.", { exact: true }).isVisible()).toBe(true);
    expect(await goal.count()).toBe(0);
    expect(await request.getByText("Current goal", { exact: true }).isVisible()).toBe(true);
    expect(await request.getByText("Last update").isVisible()).toBe(true);
    const choices = request.getByRole("group", { name: "Which goal should Opal pursue next?" });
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
    await custom.fill("Draft before resizing");
    await tab.setViewportSize({ width: 320, height: 340 });
    await tab.getByRole("dialog", { name: "Ingredients layout" }).waitFor();
    expect(await custom.inputValue()).toBe("Draft before resizing");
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
    await request.getByText("Goal details", { exact: true }).click();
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
    expect(await panel.getByText("Partly finished", { exact: true }).isVisible()).toBe(true);
    expect(await panel.getByText("Opal will check when the helper is free.").isVisible()).toBe(true);
    expect(await panel.locator(".work-said").first().innerText()).toContain("I saved December 4–17 meal details");
    expect(await panel.getByRole("button", { name: /retry|drop/i }).count()).toBe(0);
    expect(await panel.getByText("Save verified buying links.").isVisible()).toBe(true);
    expect(await panel.getByRole("button", { name: /Check and finish|Finish remaining work|Close request|Stop all further work/ }).count()).toBe(0);
    await panel.getByRole("button", { name: "Close", exact: true }).click();

    await tab.getByRole("listitem", { name: /Buying links/ }).click();
    expect(await tab.locator("dialog:modal").count()).toBe(0);
    const remaining = tab.getByRole("region", { name: "Buying links" });
    expect(await remaining.getByText("Add buying links for Thursday.", { exact: true }).isVisible()).toBe(true);
    expect(await remaining.getByRole("button", { name: "Finish remaining work" }).count()).toBe(0);
    expect(await remaining.getByText("Verification blocked", { exact: true }).isVisible()).toBe(true);
    await tab.route("**/api/requests/missing-links/again", route => route.fulfill({ json: { started: true } }));
    const checking = tab.waitForRequest("**/api/requests/missing-links/again");
    await remaining.getByRole("button", { name: "Check again" }).click();
    await checking;
    await remaining.waitFor({ state: "hidden" });
    expect(await tab.getByRole("listitem", { name: /Buying links: Verification blocked/ }).isVisible()).toBe(true);

    await tab.route("**/api/runs/meal-plan/log", route => route.fulfill({ json: { steps: [], text: "", thinking: false } }));
    const answers: unknown[] = [];
    await tab.route("**/api/answer", async route => {
      answers.push(route.request().postDataJSON());
      await route.fulfill({ json: { ok: true } });
    });
    await tab.getByRole("listitem", { name: /^Meal details:/ }).click();
    expect(await tab.getByText("Can you match the recipes to my two-week menu and save them?").isVisible()).toBe(true);
    expect(await tab.getByText("Optional follow-ups").isVisible()).toBe(true);
    const stock = tab.getByRole("group", { name: "Check which Geylang shops have the ingredients in stock?" });
    const delivery = tab.getByRole("group", { name: "Check which shops deliver to your address?" });
    expect(await stock.getByRole("button", { name: "Check delivery" }).count()).toBe(0);
    await stock.getByRole("button", { name: "Leave stock unconfirmed" }).click();
    await delivery.getByRole("button", { name: "Check delivery", exact: true }).click();
    expect(answers).toEqual([]);
    await stock.getByRole("button", { name: "Send", exact: true }).click();
    await delivery.getByRole("button", { name: "Send", exact: true }).click();
    await expect.poll(() => answers).toEqual([{ askId: "stock", option: ["Leave stock unconfirmed"] }, { askId: "delivery", option: ["Check delivery"] }]);
    answers.length = 0;
    await tab.getByRole("region", { name: "Meal details" }).getByRole("button", { name: "Close", exact: true }).click();
    await tab.getByRole("listitem", { name: "Dinner research: Waiting for your answer" }).click();
    expect(await tab.getByRole("region", { name: "Dinner research" }).getByText("Waiting for your answer").isVisible()).toBe(true);
    await tab.getByRole("button", { name: "Answer question" }).click();
    const dialog = tab.getByRole("dialog", { name: "Plan meals" });
    const send = dialog.getByRole("button", { name: "Send", exact: true });
    const other = dialog.getByRole("textbox", { name: "Other" });
    expect(await send.isDisabled()).toBe(true);
    const sendFilter = () => send.evaluate(button => getComputedStyle(button).filter);
    expect(await sendFilter()).toBe("grayscale(1)");
    await other.fill("   ");
    await other.press("Enter");
    expect(await send.isDisabled()).toBe(true);
    await other.fill("Snacks");
    expect(await send.isEnabled()).toBe(true);
    expect(await sendFilter()).toBe("none");
    await other.fill("");
    const breakfast = dialog.getByRole("button", { name: "Breakfast" });
    await breakfast.click();
    expect(await send.isEnabled()).toBe(true);
    await breakfast.click();
    expect(await send.isDisabled()).toBe(true);
    expect(await sendFilter()).toBe("grayscale(1)");
    const fits = await dialog.evaluate(el => {
      const box = el.getBoundingClientRect();
      const chip = document.querySelector('[data-work="meal-plan"]').getBoundingClientRect();
      return el.matches(":modal") && box.width > chip.width && box.top >= 0 && box.bottom <= innerHeight &&
        el.scrollHeight > el.clientHeight && getComputedStyle(el, "::backdrop").backdropFilter.includes("blur");
    });
    expect(fits).toBe(true);
    await tab.getByRole("button", { name: "Breakfast" }).click();
    await tab.getByRole("button", { name: "Dinner" }).click();
    await other.fill("Snacks");
    expect(answers).toEqual([]);
    await send.click();
    await expect.poll(() => answers).toEqual([{ askId: "meals", option: ["Breakfast", "Dinner", "Snacks"] }]);
    expect(await dialog.evaluate(el => el.scrollTop > 0)).toBe(true);
    await tab.keyboard.press("Escape");
    await dialog.waitFor({ state: "hidden" });
    expect(await tab.locator('[data-work="meal-plan"]').evaluate(el => el === document.activeElement)).toBe(true);

    await tab.getByRole("listitem", { name: /Dinner day/ }).click();
    const day = tab.getByRole("region", { name: "Dinner day" });
    await tab.route("**/api/requests/meal-day/answer", route => route.fulfill({ json: { started: true } }));
    const confirmDay = day.getByRole("button", { name: "Send", exact: true });
    expect(await confirmDay.isDisabled()).toBe(true);
    await tab.emulateMedia({ reducedMotion: "no-preference" });
    await day.getByRole("button", { name: "Friday" }).click();
    const heights = await confirmDay.evaluate(el => {
      const bounce = el.getAnimations().find(a => a instanceof CSSAnimation && a.animationName === "choices-send-bounce")!;
      bounce.pause();
      return [0, 144, 288, 432, 576, 2000, 3599, 3744].map(time => {
        bounce.currentTime = time;
        return parseFloat(getComputedStyle(el).translate.split(" ")[1] ?? "0");
      });
    });
    [0, -5, 0, -3, 0, 0, 0, -5].forEach((height, i) => expect(heights[i]).toBeCloseTo(height));
    expect(await confirmDay.evaluate(el => el === document.activeElement)).toBe(true);
    await tab.emulateMedia({ reducedMotion: "reduce" });
    expect(await confirmDay.evaluate(el => el.getAnimations().length)).toBe(0);
    const sentDay = tab.waitForRequest("**/api/requests/meal-day/answer");
    await tab.keyboard.press("Enter");
    expect((await sentDay).postDataJSON()).toEqual({ text: "Friday" });
    await day.waitFor({ state: "hidden" });

    const replies: string[] = [];
    await tab.route("**/api/requests/meal-reply/answer", async route => {
      replies.push(route.request().postDataJSON().text);
      await route.fulfill({ json: { started: true } });
    });
    await tab.getByRole("listitem", { name: /Dinner preferences/ }).click();
    const reply = tab.getByRole("dialog", { name: "Dinner preferences" });
    await reply.getByRole("textbox", { name: "Your answer" }).fill("Friday");
    await reply.getByRole("button", { name: "Send answer" }).click();
    await expect.poll(() => replies).toEqual(["Friday"]);
    await reply.waitFor({ state: "hidden" });
    await tab.getByRole("listitem", { name: /Dinner preferences/ }).click();
    await reply.waitFor();
    await tab.mouse.click(2, 2);
    await reply.waitFor({ state: "hidden" });
  } finally {
    await browser.close();
    await server.close();
  }
}, 60000);
