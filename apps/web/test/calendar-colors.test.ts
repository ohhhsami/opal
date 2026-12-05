import { expect, it } from "vitest";
import type { PersonalRow } from "@egg/schema";
import { entryColor } from "../src/personal/entry-tone.ts";

it("keeps a calendar source together across events and honors its category tone", () => {
  const row = { kind: "calendar", key: "first", context: "Bookings" } as PersonalRow;
  expect(entryColor(row)).toBe(entryColor({ ...row, key: "later", series: "repeat" }));
  expect(entryColor({ ...row, category: "Workshop" })).toBe(entryColor({ ...row, key: "other", category: "Workshop" }));
  expect(entryColor({ ...row, tone: "amber" })).toBe("var(--calendar-amber)");
  expect(entryColor({ ...row, kind: "tasks", tone: "amber" })).toBe("var(--egg-tone-amber)");
});
