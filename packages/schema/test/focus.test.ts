import { describe, expect, it } from "vitest";
import { type Collection, type EggRecord, focusItems, inferFocus, ModuleFocus, quickData } from "../src/index.ts";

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
});
