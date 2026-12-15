import { checkFiles } from "@egg/checker";
import { loadDefinition, serialise } from "@egg/schema";
import { describe, expect, it } from "vitest";
import { applyOps } from "../src/data/ops.ts";
import { eggMap, mapChanges, pageOutline } from "../src/definition/map.ts";
import { FakeDriver } from "../src/runs/fake.ts";
import { Services } from "../src/services.ts";
import { files, newEgg, orders, page } from "./fixture.ts";

const settings = { egg: "Test", agent: "fake" as const, models: { voice: "", drawer: "", thinker: null, helper: null, judge: "" }, sandbox: false };
const asFiles = (list: { path: string; content: string }[]) => Object.fromEntries(list.map((f) => [f.path, f.content]));
const withModule = (extra: Record<string, unknown> = {}) => asFiles([
  ...files({ "collections/c_orders.json": { ...orders, module: "sales" }, "pages/p_home.json": { ...page, module: "sales" }, ...extra }),
  { path: "egg.json", content: serialise({ name: "Test", format: 1, modules: [{ id: "sales", name: "Sales", why: "what she sells" }] }) },
]);

describe("the egg map", () => {
  it("has one line per thing, with counts, fields, blocks and why", () => {
    const { definition } = loadDefinition(withModule());
    const map = eggMap(definition, { c_orders: 3 });
    expect(map).toContain('sales "Sales" · what she sells');
    expect(map).toContain('c_orders "Orders" 3 · Order, Status, Due, Total, Contact · orders to fulfil');
    expect(map).toContain("v_orders_main table+board+calendar");
    expect(map).toContain('p_home "Orders" home · StatRow Stat CollectionView(v_orders_main) QuickAdd(c_orders) data(c_orders) · open orders at a glance');
    expect(map.split("\n").length).toBeLessThan(8);
  });

  it("narrows to a keeper's module, and puts loose things under no module", () => {
    const { definition } = loadDefinition(withModule({ "collections/c_notes.json": { ...orders, id: "c_notes", name: "Notes", module: undefined } }));
    expect(eggMap(definition, {}, { module: "sales" })).not.toContain("c_notes");
    expect(eggMap(definition)).toContain('(no module)\n  c_notes "Notes"');
  });

  it("says only what changed", () => {
    expect(mapChanges("a\n  b", "a\n  c")).toBe("- b\n+ c");
    expect(mapChanges("a", "a")).toBe("");
  });

  it("zooms into a page as an outline", () => {
    const { definition } = loadDefinition(withModule());
    const outline = pageOutline(definition.pages.p_home!);
    expect(outline).toContain("    stats StatRow\n      s_open Stat \"Open\" /data/open");
  });

  it("sends back new things a hatchling leaves off the map", () => {
    const base = loadDefinition(withModule()).definition;
    const loose = { ...page, id: "p_more", kind: "page", why: undefined, module: undefined };
    const { errors } = checkFiles(withModule({ "pages/p_more.json": loose, "collections/c_x.json": { ...orders, id: "c_x", why: undefined } }), { author: "hatchling", base });
    const on = errors.filter((e) => e.rule === "on-the-map").map((e) => `${e.file}${e.path}`);
    expect(on).toEqual(expect.arrayContaining(["collections/c_x.json/why", "collections/c_x.json/module", "pages/p_more.json/why", "pages/p_more.json/module"]));
    const placed = { ...loose, why: "more orders", parent: "p_home" };
    const ok = checkFiles(withModule({ "pages/p_more.json": placed }), { author: "hatchling", base });
    expect(ok.errors.filter((e) => e.rule === "on-the-map")).toEqual([]);
  });

  it("travels whole with a new session's first turn, then only as changes", async () => {
    const egg = await newEgg();
    const driver = new FakeDriver();
    const s = new Services(egg, { driver, settings, keys: {} });
    driver.script({ say: "Done." }, { say: "Done." }, { say: "Done." });
    await s.runs.start({ hatchling: "h_first", request: "hello", origin: "chat" });
    expect(driver.prompts[0]).toMatch(/^## The map\n\n[\s\S]*c_orders "Orders" 0[\s\S]*hello\n\nOpal's Apps/);
    await s.runs.start({ hatchling: "h_first", request: "again", origin: "chat" });
    expect(driver.prompts[1]).toBe("again\n\n" + driver.prompts[0]!.split("hello\n\n")[1]);
    applyOps(egg.data, { actor: "user", ops: [{ op: "record.create", collection: "c_orders", data: { f_name: "A" } }] });
    await s.runs.start({ hatchling: "h_first", request: "once more", origin: "chat" });
    expect(driver.prompts[2]).toContain('## The map, changed since your last turn\n\n- c_orders "Orders" 0');
    expect(driver.prompts[2]).toContain('+ c_orders "Orders" 1');
  });
});
