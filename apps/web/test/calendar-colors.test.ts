import { expect, it } from "vitest";
import type { PersonalRow } from "@egg/schema";
import { entryColor } from "../src/personal/entry-tone.ts";

it("retains series and category colors while varying uncategorized events from one calendar", () => {
  const row = { kind: "calendar", key: "first", context: "Bookings" } as PersonalRow;
  expect(entryColor(row)).toBe(entryColor({ ...row, key: "later", series: row.key }));
  expect(new Set(Array.from({ length: 30 }, (_, i) => entryColor({ ...row, key: "event-" + i }))).size).toBeGreaterThanOrEqual(6);
  expect(entryColor({ ...row, category: "Workshop" })).toBe(entryColor({ ...row, key: "other", category: "Workshop" }));
  expect(entryColor({ ...row, tone: "amber" })).toBe("var(--calendar-amber)");
  expect(entryColor({ ...row, kind: "tasks", tone: "amber" })).toBe("var(--egg-tone-amber)");
});
