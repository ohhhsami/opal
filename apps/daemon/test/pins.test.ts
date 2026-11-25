import { type Hatchling, MAX_HATCHLING_PINS, serialise } from "@egg/schema";
import { describe, expect, it } from "vitest";
import { PIN_LOOK } from "../src/pins.ts";
import { FakeDriver } from "../src/runs/fake.ts";
import { Services } from "../src/services.ts";
import { first, newEgg, page } from "./fixture.ts";

const settings = { egg: "Test", agent: "fake" as const, models: { voice: "", drawer: "", thinker: null, helper: null, judge: "" }, sandbox: false };
const DAY = 24 * 3600_000;
const TITLES = { p_due: "Due", p_stock: "Stock", p_plan: "Plan", p_money: "Money", p_health: "Health" };

async function setup() {
  const egg = await newEgg();
  const driver = new FakeDriver();
  const s = new Services(egg, { driver, settings, keys: {} });
  await egg.store.userEdit([
    { path: "egg.json", content: serialise({ ...egg.definition.egg, modules: [{ id: "health", name: "Health", icon: "heart" }] }) },
    ...Object.entries(TITLES).map(([id, title], i) => ({ path: `pages/${id}.json`, content: serialise({ ...page, id, title, kind: "page", order: `b${i}`, ...(id === "p_health" ? { module: "health" } : {}) }) })),
    { path: "pages/p_order.json", content: serialise({ id: "p_order", title: "Order", kind: "record", collection: "c_orders", components: [{ id: "root", component: "Page", children: [] }] }) },
  ], "Pages");
  await egg.store.flush();
  expect(Object.keys(egg.definition.pages).sort()).toEqual(["p_due", "p_health", "p_home", "p_money", "p_order", "p_plan", "p_stock"]);
  const settle = async () => { for (let i = 0; i < 250 && s.runs.running().length; i++) await new Promise((r) => setTimeout(r, 20)); };
  return { egg, s, driver, h: first(egg), settle };
}
const shown = (s: Services, now?: Date) => s.pins.list(now).map((p) => [p.page, p.by]);

describe("pins on the rail", () => {
  it("the owner pins as many pages as they like, and theirs come first", async () => {
    const { s, h } = await setup();
    expect(s.pins.fromHatchling(h, { page: "p_plan", why: "Trip on Friday" })).toMatch(/^Pinned/);
    for (const id of ["p_due", "p_stock", "p_money", "p_health", "p_home"]) s.pins.set(id, true);
    expect(shown(s)).toEqual([["p_due", "user"], ["p_stock", "user"], ["p_money", "user"], ["p_health", "user"], ["p_home", "user"], ["p_plan", "h_first"]]);
    s.pins.set("p_stock", false);
    expect(shown(s).map(([p]) => p)).not.toContain("p_stock");
    expect(() => s.pins.set("p_gone", true)).toThrow();
    expect(() => s.pins.set("p_order", true)).toThrow();
  });

  it(`hatchlings share ${MAX_HATCHLING_PINS} pins, and none of them touches the owner's`, async () => {
    const { s, h, egg } = await setup();
    const seen: number[] = [];
    egg.stream.subscribe((ev) => { if (ev.type === "pins") seen.push(ev.pins.length); });
    for (const id of ["p_due", "p_stock", "p_plan"]) expect(s.pins.fromHatchling(h, { page: id })).toMatch(/^Pinned/);
    expect(s.pins.fromHatchling(h, { page: "p_money" })).toMatch(/3 pins at most/);
    // Pinning again what a hatchling already holds changes it in place.
    expect(s.pins.fromHatchling(h, { page: "p_due", why: "Rent due" })).toMatch(/^Pinned/);
    expect(s.pins.list().find((p) => p.page === "p_due")?.why).toBe("Rent due");
    expect(seen).toEqual([1, 2, 3, 3]);
    // The owner's pins are not counted, and are not a hatchling's to take off or take over.
    s.pins.set("p_money", true);
    expect(s.pins.fromHatchling(h, { page: "p_money", remove: true })).toMatch(/the user's/);
    expect(s.pins.fromHatchling(h, { page: "p_money" })).toMatch(/already pinned/);
    expect(shown(s)).toContainEqual(["p_money", "user"]);
    // The owner keeping a hatchling's pin makes it theirs, which frees a place.
    s.pins.set("p_stock", true);
    expect(s.pins.fromHatchling(h, { page: "p_health" })).toMatch(/^Pinned/);
    expect(s.pins.fromHatchling(h, { page: "p_health", remove: true })).toBe("Unpinned.");
    expect(s.pins.fromHatchling(h, { page: "p_order" })).toMatch(/Nothing to pin/);
  });

  it("a pin the owner took off a hatchling stays off", async () => {
    const { s, h } = await setup();
    s.pins.fromHatchling(h, { page: "p_due" });
    s.pins.set("p_due", false);
    expect(shown(s)).toEqual([]);
    expect(s.pins.fromHatchling(h, { page: "p_due" })).toMatch(/took that pin off/);
    expect(s.pins.notes()).toMatch(/leave them unpinned: p_due/);
    // After a month it may be offered again. The owner can pin it any time.
    expect(s.pins.fromHatchling(h, { page: "p_due" }, new Date(Date.now() + 31 * DAY))).toMatch(/^Pinned/);
    s.pins.set("p_due", true);
    expect(shown(s)).toEqual([["p_due", "user"]]);
  });

  it("a time sensitive pin goes on its own after its day", async () => {
    const { s, h } = await setup();
    const now = new Date(2026, 10, 25, 10);
    expect(s.pins.fromHatchling(h, { page: "p_plan", until: "2026-11-24" }, now)).toMatch(/Today is 2026-11-25/);
    expect(s.pins.fromHatchling(h, { page: "p_plan", until: "soon" }, now)).toMatch(/YYYY-MM-DD/);
    for (const id of ["p_plan", "p_due", "p_stock"]) s.pins.fromHatchling(h, { page: id, until: "2026-11-27" }, now);
    expect(shown(s, new Date(2026, 10, 27, 23))).toHaveLength(3);
    const after = new Date(2026, 10, 28, 1);
    expect(shown(s, after)).toEqual([]);
    expect(s.pins.fromHatchling(h, { page: "p_money" }, after)).toMatch(/^Pinned/);
  });

  it("a keeper pins only pages of its own module", async () => {
    const { s, h } = await setup();
    const keeper = { ...h, id: "h_health", kind: "keeper", module: "health" } as Hatchling;
    expect(s.pins.fromHatchling(keeper, { page: "p_due" })).toMatch(/your own module/);
    expect(s.pins.fromHatchling(keeper, { page: "p_health" })).toMatch(/^Pinned/);
    s.pins.fromHatchling(h, { page: "p_due" });
    expect(s.pins.fromHatchling(keeper, { page: "p_due", remove: true })).toMatch(/your own module/);
  });

  it("one record is pinned like a page, and its pin goes when it does", async () => {
    const { s, h, egg } = await setup();
    const { applyOps } = await import("../src/data/ops.ts");
    const made = applyOps(egg.data, { actor: "user", reason: "Add", ops: [{ op: "record.create", collection: "c_orders", data: { f_name: "Protein at breakfast" } }] });
    const id = made.created[0]!;
    s.pins.set(id, true);
    expect(shown(s)).toEqual([[id, "user"]]);
    s.pins.visit(id);
    expect(s.pins.notes()).toContain(`- ${id} "Protein at breakfast" (a record) by the user`);
    expect(s.pins.notes()).toContain(`- ${id} "Protein at breakfast" (a record) 1 times`);
    s.pins.set(id, false);
    expect(s.pins.fromHatchling(h, { page: id, why: "Every morning" })).toMatch(/^Pinned/);
    expect(s.pins.fromHatchling({ ...h, id: "h_health", module: "health" } as Hatchling, { page: id, remove: true })).toMatch(/your own module/);
    expect(() => s.pins.set("r_nothing", true)).toThrow();
    applyOps(egg.data, { actor: "user", reason: "Delete", ops: [{ op: "record.delete", id }] });
    expect(shown(s)).toEqual([]);
  });

  it("a pin the user asked for in chat is theirs, and a routine cannot claim that", async () => {
    const { s, driver, settle } = await setup();
    driver.script({ calls: [{ tool: "pin", args: { page: "p_due", asked: true } }], say: "Pinned." });
    await s.runs.start({ hatchling: "h_first", request: "Pin the due page", origin: "chat" });
    await settle();
    expect(shown(s)).toEqual([["p_due", "user"]]);
    driver.script({ calls: [{ tool: "pin", args: { page: "p_stock", asked: true, why: "Opened daily" } }] });
    await s.runs.start({ hatchling: "h_first", request: "Routine", origin: "schedule" });
    await settle();
    expect(shown(s)).toEqual([["p_due", "user"], ["p_stock", "h_first"]]);
  });
});

describe("the daily look at the pins", () => {
  it("starts a day after the clock was set, only when there is something to look at", async () => {
    const { s } = await setup();
    const t0 = new Date(2026, 10, 25, 9);
    expect(s.pins.due(t0)).toBe(false);
    const next = new Date(t0.getTime() + DAY + 60_000);
    // Nothing was opened and no hatchling holds a pin: no look, and nothing spent.
    expect(s.pins.due(next)).toBe(false);
    s.pins.visit("p_due", new Date(t0.getTime() + 3600_000));
    s.pins.visit("p_order", next);
    expect(s.pins.due(new Date(t0.getTime() + DAY - 60_000))).toBe(false);
    expect(s.pins.due(next)).toBe(true);
    expect(s.pins.due(new Date(next.getTime() + 60_000))).toBe(false);
    expect(await s.scheduler.tick(new Date(next.getTime() + DAY + 60_000))).not.toContain("h_first/pins");
  });

  it("the first hatchling looks without a word, with what is pinned and what is opened", async () => {
    const { s, driver, egg, settle } = await setup();
    const now = new Date(2026, 10, 25, 9);
    for (let i = 0; i < 5; i++) s.pins.visit("p_stock", now);
    s.pins.visit("p_due", new Date(now.getTime() - 20 * DAY));
    s.pins.set("p_money", true);
    const thread = egg.db.meta(`session:h_first:${s.stage.thread}`);
    driver.script({ calls: [{ tool: "pin", args: { page: "p_stock", why: "Opened every day" } }], say: "Pinned Stock." });
    await s.pins.look(now);
    await settle();
    const prompt = driver.prompts.at(-1)!;
    expect(prompt).toContain(PIN_LOOK);
    expect(prompt).toContain('- p_money "Money" by the user');
    expect(prompt).toContain('- p_stock "Stock" 5 times');
    expect(prompt).not.toMatch(/p_due "Due" \d+ times/);
    expect(prompt).toContain("Hatchlings hold 0 of 3 pins.");
    expect(shown(s, now)).toEqual([["p_money", "user"], ["p_stock", "h_first"]]);
    // It is no part of the conversation: nothing is said, and the thread's memory is left alone.
    expect(s.stage.snapshot().bubbles).toEqual([]);
    expect(egg.db.meta(`session:h_first:${s.stage.thread}`)).toBe(thread);
    expect(egg.db.meta("session:h_first:pins")).toBe("fake");
  });
});
