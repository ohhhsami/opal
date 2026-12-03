import type { Page } from "@egg/schema";
import { describe, expect, it } from "vitest";
import { moveRow, type Seat } from "../src/views/page-row.ts";

const page = (id: string) => ({ id, title: id }) as Page;
const order = ["a", "b", "c", "d", "e"];
/** The row with `id` in front and its neighbours at the sides. */
const around = (id: string): Seat[] => {
  const i = order.indexOf(id);
  const seats: Seat[] = [];
  if (i > 0) seats.push({ page: page(order[i - 1]!), slot: "left" });
  seats.push({ page: page(id), slot: "focus" });
  if (i < order.length - 1) seats.push({ page: page(order[i + 1]!), slot: "right" });
  return seats;
};
const empty = { key: "", seats: [], leaving: [] };
const show = (seats: Seat[]) => seats.map((s) => `${s.page.id}:${s.slot}${s.from ? `<${s.from}` : ""}`);

describe("the row of pages", () => {
  it("unfolds together when nothing was in front", () => {
    expect(show(moveRow(empty, around("b"), order, 0).seats)).toEqual(["a:left", "b:focus", "c:right"]);
  });

  it("moves along by one: the far page leaves past its side and a new one comes in past the other", () => {
    const row = moveRow(moveRow(empty, around("b"), order, 0), around("c"), order, 1000);
    expect(show(row.seats)).toEqual(["b:left", "c:focus", "d:right<right"]);
    expect(show(row.leaving)).toEqual(["a:far-left"]);
    const back = moveRow(moveRow(empty, around("c"), order, 0), around("b"), order, 1000);
    expect(show(back.seats)).toEqual(["a:left<left", "b:focus", "c:right"]);
    expect(show(back.leaving)).toEqual(["d:far-right"]);
  });

  it("jumps as one: everything leaves the way the row moves, and the new pages follow", () => {
    const row = moveRow(moveRow(empty, around("a"), order, 0), around("d"), order, 1000);
    expect(show(row.seats)).toEqual(["c:left<right", "d:focus<right", "e:right<right"]);
    expect(show(row.leaving)).toEqual(["a:far-left", "b:far-left"]);
  });

  it("puts the sides away past their own side, and brings them back from there", () => {
    const open = moveRow(empty, around("b"), order, 0);
    const alone = moveRow(open, [{ page: page("b"), slot: "focus" }], order, 1000);
    expect(show(alone.leaving)).toEqual(["a:far-left", "c:far-right"]);
    // Both are done leaving: they come back as new panels.
    const again = moveRow({ ...alone, leaving: [] }, around("b"), order, 2000);
    expect(show(again.seats)).toEqual(["a:left<left", "b:focus", "c:right<right"]);
  });

  it("takes back a page still on its way out, and forgets one that has gone", () => {
    const moved = moveRow(moveRow(empty, around("b"), order, 0), around("c"), order, 1000);
    const back = moveRow(moved, around("b"), order, 1100);
    expect(show(back.seats)).toEqual(["a:left", "b:focus", "c:right"]);
    expect(show(back.leaving)).toEqual(["d:far-right<right"]);
    const later = moveRow(moved, around("d"), order, 5000);
    expect(show(later.leaving)).toEqual(["b:far-left"]);
  });

  it("is gone at once when nothing is in front any more", () => {
    expect(moveRow(moveRow(empty, around("b"), order, 0), [], order, 1000).leaving).toEqual([]);
  });
});
