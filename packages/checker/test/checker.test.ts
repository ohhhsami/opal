import { loadDefinition, serialise } from "@egg/schema";
import { describe, expect, it } from "vitest";
import { checkFiles } from "../src/index.ts";

const collection = { id: "c_tasks", name: "Tasks", title: "f_name", fields: [{ id: "f_name", name: "Task", type: "text" }, { id: "f_due", name: "Due", type: "date" }, { id: "f_state", name: "State", type: "select", options: [{ id: "o_open", name: "Open" }] }, { id: "f_cost", name: "Cost", type: "money", currency: "USD" }] };
const view = { id: "v_tasks", collection: "c_tasks", layout: "table", fields: ["f_name", "f_due"], layouts: {} };
const page = (components: unknown[], extra: Record<string, unknown> = {}) => ({ id: "p_home", title: "Home", kind: "home", data: { open: { collection: "c_tasks", aggregate: { fn: "count" } }, byState: { collection: "c_tasks", aggregate: { fn: "count" }, group: "f_state" } }, components, ...extra });
const files = (p: unknown, more: Record<string, unknown> = {}) => Object.fromEntries(Object.entries({ "egg.json": { name: "T", format: 1 }, "collections/c_tasks.json": collection, "views/v_tasks.json": view, "pages/p_home.json": p, ...more }).map(([k, v]) => [k, serialise(v)]));
const rules = (p: unknown, more?: Record<string, unknown>, author: "user" | "hatchling" = "hatchling") => checkFiles(files(p, more), { author }).errors.map((e) => e.rule);
const root = (...children: string[]) => ({ id: "root", component: "Page", children });

describe("the checker", () => {
  it("passes a small, quiet page", () => {
    expect(rules(page([root("s", "v", "a"), { id: "s", component: "StatRow", children: ["s1"] }, { id: "s1", component: "Stat", label: "Open", value: { "@path": "/data/open" } }, { id: "v", component: "CollectionView", view: "v_tasks" }, { id: "a", component: "QuickAdd", collection: "c_tasks" }]))).toEqual([]);
  });

  it("rejects what is outside the vocabulary", () => {
    expect(rules(page([root("x"), { id: "x", component: "Carousel" }]))).toContain("known-component");
    expect(rules(page([root("x"), { id: "x", component: "Heading", text: "Tasks", color: "red" }]))).toContain("props");
    expect(rules(page([root("x"), { id: "x", component: "Heading", text: "<b>Tasks</b>" }]))).toContain("vocabulary-only");
    expect(rules(page([root("x"), { id: "x", component: "Heading", text: "Tasks \u{1F389}" }]))).toContain("vocabulary-only");
    expect(rules(page([root("x"), { id: "x", component: "Button", label: "Go", action: { functionCall: { "@call": "eval", args: {} } } }]))).toContain("props");
  });

  it("enforces the anti-slop rules on what a hatchling writes, and never on the user's own words", () => {
    const wordy = page([root("h"), { id: "h", component: "Heading", text: "Welcome to your new task manager where you track everything" }]);
    expect(rules(wordy)).toEqual(expect.arrayContaining(["word-budget", "no-filler"]));
    expect(rules(wordy, undefined, "user")).toEqual([]);
    expect(rules(page([root("t"), { id: "t", component: "Text", text: "This page shows your tasks." }]))).toContain("no-explaining");
    expect(rules(page([root("t"), { id: "t", component: "Text", text: "" }]))).toEqual([]);
    const two = page([root("a", "b"), { id: "a", component: "StatRow", children: ["s1"] }, { id: "b", component: "StatRow", children: ["s2"] }, { id: "s1", component: "Stat", label: "Open", value: { "@path": "/data/open" } }, { id: "s2", component: "Stat", label: "All", value: { "@path": "/data/open" } }]);
    expect(rules(two)).toEqual(expect.arrayContaining(["summary-budget", "no-repeats"]));
  });

  it("leaves text that was already there alone", () => {
    const text = "My own long note about how I like to plan the week, which is nobody's business but mine.";
    const p = page([root("t"), { id: "t", component: "Text", text }]);
    const base = loadDefinition(files(p)).definition;
    expect(checkFiles(files(p), { author: "hatchling", base }).errors).toEqual([]);
  });

  it("resolves every binding and reference", () => {
    expect(rules(page([root("s"), { id: "s", component: "Stat", label: "Open", value: { "@path": "/data/nope" } }]))).toContain("binding-resolves");
    expect(rules(page([root("s"), { id: "s", component: "Stat", label: "Open", value: { "@path": "/data/byState" } }]))).toContain("binding-shape");
    expect(rules(page([root("v"), { id: "v", component: "CollectionView", view: "v_missing" }]))).toContain("ref-resolves");
    expect(rules(page([root("a"), { id: "a", component: "QuickAdd", collection: "c_tasks", fields: ["f_zzz"] }]))).toContain("ref-resolves");
    expect(rules(page([root("a")]))).toContain("child-exists");
    expect(rules(page([root(), { id: "lost", component: "Divider" }]))).toContain("reachable");
    expect(rules(page([root("s"), { id: "s", component: "Stat", label: "Open", value: { "@path": "/data/open" } }]))).toEqual(["allowed-parents"]);
    expect(rules(page([root("d"), { id: "d", component: "Deck", children: ["h"] }, { id: "h", component: "Heading", text: "Hi" }]))).toContain("allowed-children");
    expect(rules(page([root("sl")]), undefined)).toContain("child-exists");
  });

  it("makes a page fit its panel", () => {
    const tall = page([root("a", "b"), { id: "a", component: "Table", view: "v_tasks", size: "large" }, { id: "b", component: "Board", view: "v_tasks2", size: "large" }]);
    expect(rules(tall, { "views/v_tasks2.json": { ...view, id: "v_tasks2", layouts: { board: { groupBy: "f_state" } } } })).toContain("fits-panel");
    const tabbed = page([root("t"), { id: "t", component: "Tabs", tabs: [{ label: "List", child: "a" }, { label: "Board", child: "b" }] }, { id: "a", component: "Table", view: "v_tasks", size: "large" }, { id: "b", component: "Board", view: "v_tasks2", size: "large" }]);
    expect(rules(tabbed, { "views/v_tasks2.json": { ...view, id: "v_tasks2", layouts: { board: { groupBy: "f_state" } } } })).toEqual([]);
    expect(rules(page([root("f"), { id: "f", component: "Form", collection: "c_tasks", fields: ["f_name", "f_due", "f_state", "f_cost", "f_name", "f_due"] }]))).toContain("props");
  });

  it("checks views and queries against the data definition", () => {
    expect(rules(page([root()]), { "views/v_bad.json": { ...view, id: "v_bad", layout: "calendar", layouts: {} } })).toContain("layout-need");
    expect(rules(page([root()]), { "views/v_bad.json": { ...view, id: "v_bad", sort: [{ field: "f_gone", dir: "asc" }] } })).toContain("sort-field");
    expect(rules(page([root()], { data: { bad: { collection: "c_tasks", aggregate: { fn: "sum", field: "f_name" } } } }))).toContain("aggregate-op");
  });

  it("fails closed", () => {
    expect(checkFiles({ "pages/p_home.json": "{ not json" }).errors[0]!.rule).toBe("json");
    expect(checkFiles({ "scripts/run.json": "{}" }).errors[0]!.rule).toBe("layout");
  });

  it("checks a module's focus against the collections it names", () => {
    const egg = (focus: unknown) => ({ "egg.json": { name: "T", format: 1, modules: [{ id: "work", name: "Work", focus }] } });
    const ok = { todo: { collection: "c_tasks", filter: { all: [{ field: "f_state", isNot: "o_open" }] } }, quick: [{ label: "Task", collection: "c_tasks", data: { f_due: "$today" }, ask: ["f_name"] }] };
    expect(rules(page([root("a"), { id: "a", component: "QuickAdd", collection: "c_tasks" }]), egg(ok))).toEqual([]);
    expect(rules(page([root("a"), { id: "a", component: "QuickAdd", collection: "c_tasks" }]), egg({ asks: { collection: "c_nope" } }))).toContain("query-collection");
    expect(rules(page([root("a"), { id: "a", component: "QuickAdd", collection: "c_tasks" }]), egg({ quick: [{ label: "X", collection: "c_tasks", ask: ["f_gone"] }] }))).toContain("quick-field");
    expect(rules(page([root("a"), { id: "a", component: "QuickAdd", collection: "c_tasks" }]), egg({ metrics: [{ label: "Open", value: { collection: "c_tasks", aggregate: { fn: "count" } }, max: 10 }] }))).toEqual([]);
    expect(rules(page([root("a"), { id: "a", component: "QuickAdd", collection: "c_tasks" }]), egg({ metrics: [{ label: "Open", value: { collection: "c_tasks" } }] }))).toContain("focus-metric");
  });

  it("tells a hatchling that many of one thing is a collection, not a page each", () => {
    const trip = (id: string, title: string) => ({ id, title, kind: "page", module: "travel", data: {}, components: [root("h", "d", "s", "n"), { id: "h", component: "Heading", text: title }, { id: "d", component: "Text", text: "" }, { id: "s", component: "StatRow", children: ["s1"] }, { id: "s1", component: "Stat", label: "Days", value: 4 }, { id: "n", component: "Text", text: "" }] });
    const home = { id: "p_travel", title: "Travel", kind: "home", module: "travel", data: {}, components: [root("v"), { id: "v", component: "CollectionView", view: "v_tasks" }] };
    const egg = { "egg.json": { name: "T", format: 1, modules: [{ id: "travel", name: "Travel" }] }, "pages/p_travel.json": home };
    const base = checkFiles(files(page([root("a"), { id: "a", component: "QuickAdd", collection: "c_tasks" }]), { ...egg, "pages/p_valencia.json": trip("p_valencia", "Valencia") }), { author: "user" }).definition;
    const next = files(page([root("a"), { id: "a", component: "QuickAdd", collection: "c_tasks" }]), { ...egg, "pages/p_valencia.json": trip("p_valencia", "Valencia"), "pages/p_lisbon.json": trip("p_lisbon", "Lisbon") });
    const errors = checkFiles(next, { author: "hatchling", base }).errors;
    expect(errors.map((e) => `${e.file} ${e.rule}`)).toContain("pages/p_lisbon.json one-page-per-item");
    expect(errors.filter((e) => e.file === "pages/p_valencia.json" && e.rule === "one-page-per-item")).toEqual([]);
    const noHome = files(page([root("a"), { id: "a", component: "QuickAdd", collection: "c_tasks" }], { kind: "page" }), { "egg.json": egg["egg.json"], "pages/p_valencia.json": trip("p_valencia", "Valencia") });
    expect(checkFiles(noHome, { author: "hatchling" }).errors.map((e) => e.rule)).toContain("module-overview");
  });
});
