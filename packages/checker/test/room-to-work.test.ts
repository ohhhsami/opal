import { formatNumber, serialise } from "@egg/schema";
import { describe, expect, it } from "vitest";
import { checkFiles } from "../src/index.ts";

const trips = { id: "c_trips", name: "Trips", title: "f_name", fields: [{ id: "f_name", name: "Trip", type: "text" }, { id: "f_stage", name: "Stage", type: "select", options: [{ id: "o_a", name: "Idea" }, { id: "o_b", name: "Booked" }] }, { id: "f_places", name: "Places", type: "relation", to: "c_places" }] };
const bookings = { id: "c_bookings", name: "Bookings", title: "f_name", fields: [{ id: "f_name", name: "Booking", type: "text" }, { id: "f_trip", name: "Trip", type: "relation", to: "c_trips" }, { id: "f_cost", name: "Cost", type: "number" }] };
const places = { id: "c_places", name: "Places", title: "f_name", fields: [{ id: "f_name", name: "Place", type: "text" }] };
const record = (components: unknown[]) => ({ id: "p_trip", title: "Trip", kind: "record", collection: "c_trips", data: {}, components: [{ id: "root", component: "Page", children: components.map((c) => (c as { id: string }).id) }, ...components] });
const check = (p: unknown, cols: Record<string, unknown> = {}) => checkFiles(Object.fromEntries(Object.entries({ "egg.json": { name: "T", format: 1 }, "collections/c_trips.json": trips, "collections/c_bookings.json": bookings, "collections/c_places.json": places, "pages/p_trip.json": p, ...cols }).map(([k, v]) => [k, serialise(v)])), { author: "hatchling" }).errors.map((e) => e.rule);

describe("room to work", () => {
  it("joins a LinkedTable to its record from either side, and nothing else", () => {
    expect(check(record([{ id: "b", component: "LinkedTable", collection: "c_bookings", field: "f_trip", fields: ["f_cost"] }]))).toEqual([]);
    expect(check(record([{ id: "p", component: "LinkedTable", collection: "c_places", field: "f_places" }]))).toEqual([]);
    expect(check(record([{ id: "x", component: "LinkedTable", collection: "c_places", field: "f_trip" }]))).toContain("ref-resolves");
  });

  it("draws a status path only from a select field", () => {
    expect(check(record([{ id: "s", component: "StatusPath", field: "f_stage" }]))).toEqual([]);
    expect(check(record([{ id: "s", component: "StatusPath", field: "f_name" }]))).toContain("field-type");
  });

  it("counts a drawer as one row, whatever it holds", () => {
    const big = Array.from({ length: 6 }, (_, i) => ({ id: `l${i}`, component: "LinkedTable", collection: "c_bookings", field: "f_trip", size: "large" }));
    const inDrawer = record([{ id: "d", component: "Drawer", label: "Bookings", child: "st" }, { id: "st", component: "Stack", children: big.map((b) => b.id) }, ...big]);
    // Only root's direct children are placed by record(); the stack and tables sit inside the drawer.
    (inDrawer.components[0] as { children: string[] }).children = ["d"];
    expect(check(inDrawer)).not.toContain("fits-panel");
  });

  it("refuses an input that does not suit the field, and units on what is not a number", () => {
    const bad = { ...bookings, fields: [...bookings.fields.slice(0, 2), { id: "f_cost", name: "Cost", type: "number", input: "chips" }, { id: "f_note", name: "Note", type: "text", unit: "kg" }] };
    expect(check(record([]), { "collections/c_bookings.json": bad })).toEqual(expect.arrayContaining(["field-input", "field-unit"]));
  });

  it("shows a number with its places and unit, and a formula with at most two places", () => {
    expect(formatNumber(110, { type: "number", unit: "kg" })).toMatch(/^110 kg$/);
    expect(formatNumber(34.71783865673526, { type: "formula" })).toBe(new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 }).format(34.72));
    expect(formatNumber(2, { type: "number", decimals: 1 })).toBe(new Intl.NumberFormat(undefined, { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(2));
  });
});
