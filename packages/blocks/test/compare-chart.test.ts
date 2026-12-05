import { expect, it } from "vitest";
import { compareGroups } from "../src/render/compare-chart.tsx";

it("compares stable category keys across periods, including renamed, new and removed categories", () => {
  const series = (rows: [string, string, number | null][], additive = true) => ({
    label: "Month", additive, groups: rows.map(([key, label, value]) => ({ key, label, value })),
  });
  const current = series([["a", "Food", 51], ["b", "Books", 20], ["d", "Missing", null]]);
  const previous = series([["a", "Groceries", 40], ["c", "Travel", 15]]);
  expect(compareGroups(current, previous).map((r) => [r.label, r.change])).toEqual([
    ["Books", 20], ["Food", 11], ["Travel", -15], ["Missing", null],
  ]);
  expect(compareGroups(current, { ...previous, additive: false }).find((r) => r.key === "b")?.change).toBeNull();
});
