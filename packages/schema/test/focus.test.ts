import { describe, expect, it } from "vitest";
import { type Collection, type EggRecord, focusItems, focusMetrics, inferFocus, ModuleFocus, overviewMetrics, quickData } from "../src/index.ts";

const now = new Date(2026, 10, 25, 9);
const meals: Collection = { id: "c_meals", name: "Meals", title: "f_name", fields: [{ id: "f_name", name: "Meal", type: "text" }, { id: "f_day", name: "Day", type: "date" }, { id: "f_kcal", name: "Calories", type: "number" }] };
const tasks: Collection = { id: "c_tasks", name: "Tasks", title: "f_name", fields: [{ id: "f_name", name: "Task", type: "text" }, { id: "f_due", name: "Due", type: "date" }, { id: "f_state", name: "State", type: "select", options: [{ id: "o_open", name: "Open" }, { id: "o_done", name: "Done" }] }] };
const rec = (id: string, collection: string, data: Record<string, unknown>): EggRecord => ({ id, collection, data, createdAt: now.toISOString(), updatedAt: now.toISOString(), createdBy: "user" });
const records = [
  rec("r_a", "c_tasks", { f_name: "Book flights", f_due: "2026-11-20", f_state: "o_open" }),
  rec("r_b", "c_tasks", { f_name: "Pack", f_due: "2026-11-26", f_state: "o_open" }),
  rec("r_c", "c_tasks", { f_name: "Visa", f_due: "2026-11-24", f_state: "o_done" }),
  rec("r_d", "c_tasks", { f_name: "Hotel", f_due: "2027-02-01", f_state: "o_open" }),
];

describe("a module's focus", () => {
  it("infers what to do from a collection that can be done, late first, and leaves out done and far-off things", () => {
    const focus = inferFocus([meals, tasks]);
    const items = focusItems(focus, { c_meals: meals, c_tasks: tasks }, records, now);
    expect(items.map((i) => i.title)).toEqual(["Book flights", "Pack"]);
    expect(items[0]).toMatchObject({ lane: "todo", late: true, done: { field: "f_state", value: "o_done" } });
    expect(focus.quick[0]).toMatchObject({ collection: "c_meals", ask: ["f_name"] });
  });

  it("puts asks before things to do, and ideas last", () => {
    const focus = ModuleFocus.parse({ todo: { collection: "c_tasks", filter: { all: [{ field: "f_state", isNot: "o_done" }, { field: "f_due", within: "next-7-days" }] } }, asks: { collection: "c_tasks", filter: { all: [{ field: "f_name", is: "Hotel" }] } } });
    expect(focusItems(focus, { c_tasks: tasks }, records, now).map((i) => `${i.lane}:${i.title}`)).toEqual(["ask:Hotel", "todo:Pack"]);
  });

  it("fills a quick action's today and here", () => {
    const place: Collection = { id: "c_places", name: "Places", title: "f_name", fields: [{ id: "f_name", name: "Name", type: "text" }, { id: "f_map", name: "Map", type: "url" }, { id: "f_on", name: "On", type: "date" }] };
    const a = ModuleFocus.parse({ quick: [{ label: "Save place", collection: "c_places", data: { f_map: "$here", f_on: "$today" } }] }).quick[0]!;
    expect(quickData(a, place, "38.71000,-9.14000", now)).toEqual({ f_map: "https://maps.apple.com/?ll=38.71000,-9.14000", f_on: "2026-11-25" });
    expect(quickData(a, place, null, now)).toEqual({ f_on: "2026-11-25" });
  });

  const eaten = { collection: "c_meals", filter: { all: [{ field: "f_day", within: "today" }] }, aggregate: { fn: "sum" as const, field: "f_kcal" } };
  const food = [rec("r_m1", "c_meals", { f_name: "Toast", f_day: "2026-11-25", f_kcal: 300 }), rec("r_m2", "c_meals", { f_name: "Soup", f_day: "2026-11-25", f_kcal: 450 }), rec("r_m3", "c_meals", { f_name: "Cake", f_day: "2026-11-20", f_kcal: 900 })];
  const overview = {
    data: { eaten, all: { collection: "c_meals" }, byDay: { collection: "c_meals", group: "f_day", aggregate: { fn: "count" as const } } },
    components: [
      { id: "stray", component: "Meter", label: "Stray", value: { "@path": "/data/eaten" }, max: 9 },
      { id: "root", component: "Stack", children: ["tabs", "m_rows"] },
      { id: "tabs", component: "Tabs", children: [{ title: "Today", child: "m_food" }] },
      { id: "m_food", component: "Meter", label: "Food today", value: { "@path": "/data/eaten" }, max: 2000 },
      { id: "m_rows", component: "Meter", label: "Rows", value: { "@path": "/data/all" }, max: 5 },
      { id: "m_groups", component: "Meter", label: "Groups", value: { "@path": "/data/byDay" }, max: 5 },
    ],
  };

  it("shows the figures a focus names, each worked out from the records", () => {
    const focus = ModuleFocus.parse({ metrics: [{ label: "Food today", value: eaten, max: 2000 }, { label: "Meals", value: { collection: "c_meals", aggregate: { fn: "count" } } }] });
    expect(focusMetrics(focus, overview, { c_meals: meals }, food, now)).toEqual([{ label: "Food today", value: 750, max: 2000, format: undefined, currency: undefined }, { label: "Meals", value: 3, max: undefined, format: undefined, currency: undefined }]);
  });

  it("takes the overview's meters when the focus names none, in reading order, and only ones that give a number", () => {
    expect(overviewMetrics(overview).map((m) => m.label)).toEqual(["Food today"]);
    expect(focusMetrics(inferFocus([meals]), overview, { c_meals: meals }, food, now)).toMatchObject([{ label: "Food today", value: 750, max: 2000 }]);
    expect(focusMetrics(ModuleFocus.parse({ metrics: [] }), overview, { c_meals: meals }, food, now)).toEqual([]);
    expect(focusMetrics(inferFocus([meals]), undefined, { c_meals: meals }, food, now)).toEqual([]);
  });
});
