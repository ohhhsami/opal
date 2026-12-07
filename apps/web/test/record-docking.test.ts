import { emptyDefinition, type Page } from "@egg/schema";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";
import { createServer } from "vite";
import { expect, it } from "vitest";

it("docks records only on structured pages and closes the old record when the canvas opens", async ({ skip }) => {
  const browser = await chromium.launch({ channel: "chrome" }).catch((error: Error) => {
    if (!/executable doesn't exist|distribution .* is not found/i.test(error.message)) throw error;
    return null;
  });
  if (!browser) return skip();
  const root = fileURLToPath(new URL("../", import.meta.url));
  const server = await createServer({ root, configFile: false, define: { __EARS_BASE__: '"/ears/"' }, server: { host: "127.0.0.1", hmr: false } });
  try {
    await server.listen(0);
    const address = server.httpServer!.address();
    if (!address || typeof address !== "object") throw new Error("Missing test server");
    const definition = emptyDefinition("Dock test");
    const makePage = (id: string, block: Page["components"][number]): Page => ({
      id, kind: "page", title: id, order: id, data: {}, components: [{ id: "root", component: "Page", children: [block.id] }, block],
    });
    definition.pages = {
      p_workouts: makePage("p_workouts", { id: "intro", component: "Text", text: "Workouts" }),
      p_html: makePage("p_html", { id: "website", component: "Embed", html: "<p>Website</p>" }),
      p_pdf: makePage("p_pdf", { id: "document", component: "File", file: "file_reading" }),
    };
    definition.collections.c_workouts = { id: "c_workouts", name: "Workouts", title: "f_name", fields: [{ id: "f_name", name: "Name", type: "text" }] };
    const record = { id: "r_gym", collection: "c_workouts", data: { f_name: "Full-body gym" } };
    const tab = await browser.newPage({ viewport: { width: 1440, height: 900 }, reducedMotion: "reduce" });
    tab.setDefaultTimeout(12000);
    await tab.addInitScript(() => {
      localStorage.setItem("egg.recordSize", "side");
      Object.defineProperty(window, "EventSource", { value: class {
        constructor() { window.addEventListener("fixture-event", (e) => this.onmessage?.(e as MessageEvent)); }
        onmessage: ((event: MessageEvent) => void) | null = null;
        close() {}
      } });
    });
    const routes: Record<string, unknown> = {
      "/api/status": { egg: "Dock test", agent: { ok: true }, keys: {}, models: {} },
      "/api/snapshot": { definition, records: [record], pins: [{ page: record.id, by: "user" }], seq: 0, stage: { thread: "t_current", cards: [], bubbles: [], threads: [] }, proposals: [], growth: [], running: [] },
      "/api/room": { now: [], next: [], talks: [] }, "/api/creatures/drafts": { drafts: [] }, "/api/calls": { calls: [] },
      "/api/files/file_reading/about": { name: "reading.pdf", mime: "application/pdf", size: 346 },
      "/api/published": { mine: [], candidates: [], account: null },
    };
    await tab.route("**/api/**", route => route.fulfill({ json: routes[new URL(route.request().url()).pathname] ?? {} }));
    await tab.route("**/api/files/file_reading", route => route.fulfill({ path: fileURLToPath(new URL("./fixtures/reading.pdf", import.meta.url)), contentType: "application/pdf" }));
    await tab.goto(`http://127.0.0.1:${address.port}/?shell=flat`, { waitUntil: "domcontentloaded" });
    const rail = tab.getByRole("navigation", { name: "Pages" });
    const pinned = rail.getByRole("button", { name: "Full-body gym", exact: true });
    const recordPanel = tab.locator('[data-panel="record:r_gym"]');
    const docked = tab.locator('[data-slot="beside"]');
    await rail.getByRole("button", { name: "p_workouts" }).click();
    await pinned.click();
    await docked.getByRole("button", { name: "Centre", exact: true }).waitFor();
    await tab.evaluate(() => window.dispatchEvent(new MessageEvent("fixture-event", { data: JSON.stringify({
      type: "card", card: { id: "card_reading", kind: "file", content: { title: "Reading", file: "file_reading" } },
    }) })));
    // The canvas never opens by itself: the card waits behind the canvas button, which opens it at the card.
    expect(await tab.locator('[data-panel="stage"]').count()).toBe(0);
    await tab.locator(".canvas-button").click();
    await tab.locator('[data-panel="stage"]').waitFor();
    expect(await recordPanel.count()).toBe(0);

    for (const surface of ["canvas", "p_html", "p_pdf", "Home"]) {
      if (surface !== "canvas") await rail.getByRole("button", { name: surface, exact: true }).click();
      if (surface === "p_html") await tab.frameLocator(".site iframe").getByText("Website").waitFor();
      if (surface === "p_pdf") await tab.locator(".site canvas.egg-preview-page").waitFor();
      await pinned.click();
      await recordPanel.locator('[data-size="centre"]').waitFor();
      expect(await docked.count()).toBe(0);
      expect(await recordPanel.getByRole("button", { name: "Side", exact: true }).count()).toBe(0);
      await tab.keyboard.press("Escape");
      await recordPanel.waitFor({ state: "detached" });
      if (surface === "canvas") await tab.locator('[data-panel="stage"]').waitFor();
      if (surface.startsWith("p_")) await tab.locator(".site").waitFor();
    }
    // The owner is reading a different PDF when a background helper delivers the requested file.
    await rail.getByRole("button", { name: "p_pdf" }).click();
    const emit = (event: unknown) => tab.evaluate((data) => {
      window.dispatchEvent(new MessageEvent("fixture-event", { data: JSON.stringify(data) }));
    }, event);
    const title = "Your December 5 and 6 readings";
    await emit({ type: "card", card: { id: "card_dates", by: "h_reader", kind: "file", at: { x: 4000, y: 3000 }, content: { title, file: "file_reading" } } });
    await emit({ type: "card", card: { id: "card_other", by: "h_reader", kind: "note", at: { x: 100, y: 100 }, content: { title: "Another delivery" } } });
    await tab.locator(".site canvas.egg-preview-page").waitFor();
    expect(await tab.locator('[data-panel="stage"]').count()).toBe(0);
    await emit({ type: "bubble", bubble: { id: "b_where", who: "hatchling", hatchling: "h_first", text: `Both dates are in ${title}, under separate headings.`, at: new Date().toISOString() } });
    // Naming the card puts it first in what waits; the PDF stays until the owner opens it.
    await tab.locator(".showing-pick", { hasText: title }).waitFor();
    expect(await tab.locator('[data-panel="stage"]').count()).toBe(0);
    await tab.locator(".canvas-button").click();
    const canvas = tab.locator(".canvas");
    const delivery = canvas.locator('[data-card="card_dates"][data-spot]');
    await delivery.waitFor();
    await canvas.getByRole("img", { name: "Map", exact: true }).waitFor();
    await expect.poll(() => delivery.evaluate((el) => {
      const card = el.getBoundingClientRect(), view = el.closest(".canvas")!.getBoundingClientRect();
      return card.left >= view.left && card.left < view.right && card.top >= view.top && card.top < view.bottom;
    })).toBe(true);
    expect(await tab.locator(".site").count()).toBe(0);

    await rail.getByRole("button", { name: "p_pdf" }).click();
    await emit({ type: "card", deliveryThread: "t_current", card: { id: "card_requested", by: "h_reader", kind: "file", content: { title: "Requested reading", file: "file_reading" } } });
    await tab.locator(".showing-pick", { hasText: "Requested reading" }).click();
    await canvas.locator('[data-card="card_requested"][data-spot]').waitFor();
    await canvas.getByRole("img", { name: "Map", exact: true }).waitFor();
    await rail.getByRole("button", { name: "p_workouts" }).click();
    await pinned.click();
    await docked.getByRole("button", { name: "Centre", exact: true }).waitFor();
  } finally {
    await browser.close();
    await server.close();
  }
}, 120_000);
