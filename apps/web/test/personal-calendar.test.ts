import { expect, it } from "vitest";
import type { PersonalRow } from "@egg/schema";
import { daySlots, onDay, periodStart, iso } from "../src/personal/calendar-dates.ts";
import { entryColor } from "../src/personal/entry-tone.ts";
const event = (title: string, date: string, endsAt?: string): PersonalRow => ({
  kind: "calendar",
  title,
  date,
  endsAt,
  context: "Studio",
  key: title,
  source: { kind: "record", id: title },
  revision: "1",
  evidence: [],
});
it("lays out concurrent appointments by source duration and returns the next appointment to full width", () => {
  const day = new Date(2026, 11, 5),
    a = event("Gallery", "2026-12-05T09:15", "2026-12-05T10:45"),
    b = event("Lighting", "2026-12-05T09:45", "2026-12-05T10:30"),
    c = event("Lunch", "2026-12-05T12:00");
  expect(daySlots([c, b, a], day).map(({ start, end, lane, lanes }) => [start, end, lane, lanes])).toEqual([
    [555, 645, 0, 2],
    [585, 630, 1, 2],
    [720, 750, 0, 1],
  ]);
  expect(iso(periodStart("Week", day))).toBe("2026-11-29");
});
it("includes an overnight booking on the next day only until its actual end", () => {
  const day = new Date(2026, 11, 5);
  expect(onDay(event("Night train", "2026-12-04T23:30", "2026-12-05T02:00"), day)).toBe(true);
  expect(onDay(event("Evening", "2026-12-04T19:00", "2026-12-05T00:00"), day)).toBe(false);
  expect(entryColor({ ...event("Studio", "2026-12-05"), tone: "green" })).toBe("var(--egg-tone-green)");
});
