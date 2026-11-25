import { describe, expect, it } from "vitest";
import { type Collection, coerce, evalFormula, type EggRecord, findDate, guessSeparator, migrateData, nextDue, orderBetween, moduleHome, nextStage, pageModule, planStructure, emptyDefinition, runQuery, scopeWithin, stageFor } from "../src/index.ts";

const c: Collection = { id: "c_x", name: "X", title: "f_name", fields: [{ id: "f_name", name: "Name", type: "text" }, { id: "f_n", name: "Hours", type: "number" }, { id: "f_rate", name: "Rate", type: "money", currency: "USD" }, { id: "f_total", name: "Total", type: "formula", formula: "{Hours} * {Rate}" }, { id: "f_s", name: "State", type: "select", options: [{ id: "o_a", name: "A" }, { id: "o_b", name: "B" }] }, { id: "f_d", name: "Due", type: "date" }] };
const rec = (id: string, data: Record<string, unknown>): EggRecord => ({ id, collection: "c_x", data, createdAt: id, updatedAt: id, createdBy: "user" });
const rows = [rec("r_1", { f_name: "b", f_n: 2, f_rate: 50, f_s: "o_a", f_d: "2026-11-25" }), rec("r_2", { f_name: "a", f_n: 4, f_rate: 10, f_s: "o_b" }), rec("r_3", { f_name: "c", f_n: "n/a", f_s: "o_a" })];

describe("navigation", () => {
  it("opens a module on its overview, and gives an old egg-wide home page only to an egg's only module", () => {
    const def = emptyDefinition();
    def.egg.modules = [{ id: "health", name: "Health" }, { id: "money", name: "Money" }];
    const page = (id: string, extra: object) => ({ id, title: id, order: "m", kind: "page" as const, data: {}, components: [{ id: "root", component: "Page" }], ...extra });
    def.pages = { p_old: page("p_old", { kind: "home" }), p_log: page("p_log", { module: "health", order: "a" }), p_spend: page("p_spend", { module: "money", order: "b" }), p_money: page("p_money", { module: "money", kind: "home", order: "z" }) } as never;
    expect(pageModule(def, def.pages.p_old!)).toBeUndefined();
    expect(moduleHome(def, "health")!.id).toBe("p_log");
    expect(moduleHome(def, "money")!.id).toBe("p_money");
    expect(pageModule({ ...def, egg: { ...def.egg, modules: [def.egg.modules[0]!] } }, def.pages.p_old!)).toBe("health");
    def.pages.p_health = page("p_health", { module: "health", kind: "home" }) as never;
    expect(moduleHome(def, "health")!.id).toBe("p_health");
  });
});

describe("queries", () => {
  it("filters, sorts, groups and aggregates, with formulas computed on read", () => {
    const run = (spec: object) => runQuery({ collection: "c_x", ...spec } as never, rows, { collection: c, now: new Date(2026, 10, 24) });
    expect(run({ sort: [{ field: "f_name", dir: "asc" }] })).toMatchObject({ rows: [{ id: "r_2" }, { id: "r_1" }, { id: "r_3" }] });
    expect(run({ filter: { all: [{ field: "f_s", is: "o_a" }, { field: "f_n", gt: 1 }] } })).toMatchObject({ rows: [{ id: "r_1" }] });
    expect(run({ filter: { any: [{ field: "f_d", within: "this-week" }, { field: "f_name", contains: "A" }] } })).toMatchObject({ rows: [{ id: "r_1" }, { id: "r_2" }] });
    expect(run({ aggregate: { fn: "sum", field: "f_total" } })).toEqual({ kind: "value", value: 140 });
    expect(run({ aggregate: { fn: "count" }, group: "f_s" })).toMatchObject({ groups: [{ key: "o_a", label: "A", value: 2 }, { key: "o_b", label: "B", value: 1 }] });
    expect(run({ search: "c" })).toMatchObject({ rows: [{ id: "r_3" }] });
  });
});

describe("values", () => {
  it("converts on read and keeps what cannot convert", () => {
    expect(coerce("1,250.50", c.fields[1]!)).toEqual({ value: 1250.5 });
    expect(coerce("n/a", c.fields[1]!)).toEqual({ value: "n/a", attention: true });
    expect(coerce("b", c.fields[4]!)).toEqual({ value: "o_b" });
    expect(coerce("next friday", c.fields[5]!).value).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(findDate("lunch 3 Dec", new Date(2026, 10, 24))?.date).toBe("2026-12-03");
    expect(evalFormula('if({a} > 2, "big", "small")', () => 3)).toBe("big");
    expect(evalFormula("1 +", () => 0)).toBeNull();
  });
});

describe("structure", () => {
  it("plans a split without touching stored values, and migrates each record", () => {
    const def = { ...emptyDefinition(), collections: { c_x: c } };
    const plan = planStructure(def, { action: "split", collection: "c_x", field: "f_name", names: ["First", "Last"], separator: " " });
    expect(plan.collections[0]!.fields.find((f) => f.id === "f_name")!.hidden).toBe(true);
    expect(plan.collections[0]!.title).toBe("f_first");
    expect(migrateData(plan.migration!, { f_name: "Ada King Lovelace" })).toEqual({ f_first: "Ada", f_last: "King Lovelace" });
    expect(guessSeparator(["a, b", "c, d", "e"])).toBe(", ");
  });
});

describe("hatchlings and growth", () => {
  it("compares scopes, schedules and stages", () => {
    const wide = { read: ["*"], write: ["c_x"], definition: ["pages" as const], internet: false };
    expect(scopeWithin({ read: ["c_x.f_n"], write: ["c_x.f_n"], definition: false, internet: false }, wide)).toBe(true);
    expect(scopeWithin({ read: [], write: ["c_y"], definition: false, internet: false }, wide)).toBe(false);
    expect(nextDue("daily 07:00", new Date(2026, 10, 24, 8))!.getDate()).toBe(25);
    expect(nextDue("manual", new Date())).toBeNull();
    const s = (v: number) => ({ purposeFit: v, dataCompleteness: v, views: v, inputEase: v, automation: v, freshness: v, reliability: v });
    expect([stageFor(s(0.9), false), stageFor(s(0.2), true), stageFor(s(0.5), true), stageFor(s(0.75), true), stageFor(s(0.9), true)]).toEqual(["egg", "hatched", "fledgling", "flying", "soaring"]);
    // What the next stage takes comes from the same thresholds, and names only what falls short.
    expect(nextStage({ ...s(0.5), purposeFit: 0.9 }, true)).toMatchObject({ stage: "flying", gaps: [{ part: "overall" }, { part: "reliability" }] });
    expect(nextStage(s(0.9), true)).toBeNull();
    expect(orderBetween("a", "c")).toBe("b");
    expect(orderBetween("a", "b") > "a" && orderBetween("a", "b") < "b").toBe(true);
  });
});
