import { describe, expect, it } from "vitest";
import { nextRun, validZone } from "../src/run/schedule.ts";

const iso = (schedule: string, after: string, tz?: string): string | null => nextRun(schedule, new Date(after), tz)?.toISOString() ?? null;

describe("schedule", () => {
  it("has no next run for manual and after-build", () => {
    expect(iso("manual", "2026-11-24T10:00:00Z")).toBeNull();
    expect(iso("after-build", "2026-11-24T10:00:00Z")).toBeNull();
  });

  it("runs on weekdays only, skipping the weekend", () => {
    // 2026-11-27 is a Friday.
    expect(iso("weekdays 07:00", "2026-11-27T06:00:00Z")).toBe("2026-11-27T07:00:00.000Z");
    expect(iso("weekdays 07:00", "2026-11-27T08:00:00Z")).toBe("2026-11-30T07:00:00.000Z");
  });

  it("runs a one-off once, in the owner's zone, and never after it passed", () => {
    expect(iso("once 2026-12-01 15:00", "2026-11-24T10:00:00Z", "Asia/Singapore")).toBe("2026-12-01T07:00:00.000Z");
    expect(iso("once 2026-12-01 15:00", "2026-12-01T08:00:00Z", "Asia/Singapore")).toBeNull();
  });

  it("runs hourly an hour on", () => {
    expect(iso("hourly", "2026-11-24T10:20:00Z")).toBe("2026-11-24T11:20:00.000Z");
  });

  it("runs daily at the time given, today if still ahead, else tomorrow", () => {
    expect(iso("daily 07:00", "2026-11-24T06:59:00Z")).toBe("2026-11-24T07:00:00.000Z");
    expect(iso("daily 07:00", "2026-11-24T07:00:00Z")).toBe("2026-11-25T07:00:00.000Z");
    expect(iso("daily 07:00", "2026-12-31T08:00:00Z")).toBe("2027-01-01T07:00:00.000Z");
  });

  it("runs weekly on the day given", () => {
    // 2026-11-24 is a Tuesday.
    expect(iso("weekly mon 09:00", "2026-11-24T10:00:00Z")).toBe("2026-11-30T09:00:00.000Z");
    expect(iso("weekly tue 09:00", "2026-11-24T08:00:00Z")).toBe("2026-11-24T09:00:00.000Z");
    expect(iso("weekly tue 09:00", "2026-11-24T09:00:00Z")).toBe("2026-12-01T09:00:00.000Z");
  });

  it("means the owner's wall clock, not the data centre's", () => {
    // Helsinki is UTC+2 in winter and UTC+3 in summer.
    expect(iso("daily 07:00", "2026-11-24T04:00:00Z", "Europe/Helsinki")).toBe("2026-11-24T05:00:00.000Z");
    expect(iso("daily 07:00", "2026-11-24T05:00:00Z", "Europe/Helsinki")).toBe("2026-11-25T05:00:00.000Z");
    expect(iso("daily 07:00", "2026-07-01T12:00:00Z", "Europe/Helsinki")).toBe("2026-07-02T04:00:00.000Z");
    expect(iso("daily 07:00", "2026-11-24T10:00:00Z", "America/Los_Angeles")).toBe("2026-11-24T15:00:00.000Z");
    // Monday morning in Tokyo is still Sunday in UTC.
    expect(iso("weekly mon 09:00", "2026-11-24T10:00:00Z", "Asia/Tokyo")).toBe("2026-11-30T00:00:00.000Z");
  });

  it("keeps the wall-clock time across a daylight saving change", () => {
    // Helsinki goes to summer time on 2027-03-28.
    expect(iso("daily 07:00", "2027-03-27T06:00:00Z", "Europe/Helsinki")).toBe("2027-03-28T04:00:00.000Z");
  });

  it("falls back to UTC for an unknown zone", () => {
    expect(validZone("Mars/Olympus")).toBe("UTC");
    expect(validZone(null)).toBe("UTC");
    expect(validZone("Europe/Helsinki")).toBe("Europe/Helsinki");
  });
});
