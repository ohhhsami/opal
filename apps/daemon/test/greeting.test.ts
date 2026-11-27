import { type EggRecord, emptyDefinition } from "@egg/schema";
import { describe, expect, it } from "vitest";
import { clean, greetingNotes, partOfDay, relative } from "../src/hatchlings/greeting.ts";

const gym = {
  id: "c_gym", name: "Workouts", icon: "dumbbell", title: "f_name", why: "training",
  fields: [
    { id: "f_name", name: "Session", type: "text" },
    { id: "f_when", name: "When", type: "date" },
    { id: "f_done", name: "Done", type: "checkbox" },
  ],
};
const rec = (id: string, data: Record<string, unknown>, at = "2026-11-01T08:00:00.000Z"): EggRecord => ({ id, collection: "c_gym", data, createdAt: at, updatedAt: at, createdBy: "user" });

describe("the greeting", () => {
  const d = { ...emptyDefinition(), collections: { c_gym: gym } } as never;
  const now = new Date("2026-11-27T11:30:00");

  it("reads what is dated near now, nearest first, with whether it was done", () => {
    const notes = greetingNotes(d, [
      rec("r1", { f_name: "Full body A", f_when: "2026-11-27T07:00:00", f_done: false }),
      rec("r2", { f_name: "Long run", f_when: "2026-11-29" }),
      rec("r3", { f_name: "Old session", f_when: "2026-10-01" }),
    ], now, "Theo", "Partly cloudy, 27°");
    expect(notes).toContain("Their name: Theo.");
    expect(notes).toContain("Outside: Partly cloudy, 27°.");
    const near = notes.filter((l) => l.startsWith("- "));
    expect(near).toHaveLength(1);
    expect(near[0]).toMatch(/Workouts: Full body A \(when .*07:00, earlier today\)/);
  });

  it("reads what was just added", () => {
    const notes = greetingNotes(d, [rec("r1", { f_name: "Leg day" }, "2026-11-27T02:00:00.000Z")], now, null, null);
    expect(notes.some((l) => l.startsWith("- Workouts: Leg day (added"))).toBe(true);
    expect(notes).toContain("Their name is not known.");
  });

  it("refuses a joined or long line", () => {
    expect(clean("Good morning, Theo, it's Friday, so the week is nearly done.")).toBeNull();
    expect(clean("Tokyo is close and the bags are waiting.")).toBeNull();
    expect(clean("Tokyo is close. Pack tonight.")).toBeNull();
    expect(clean("Tokyo in two days.")).toBe("Tokyo in two days.");
  });

  it("lets go of a hello in front of the one sentence", () => {
    expect(clean("Happy Friday, Theo! How did the Full body A go?")).toBe("How did the Full body A go?");
    expect(clean("Good morning, Theo. Hope the sunshine's nice!")).toBe("Hope the sunshine's nice!");
    expect(clean("Morning, Theo, how's the day starting out?")).toBe("How's the day starting out?");
    expect(clean("Happy Friday!")).toBe("Happy Friday!");
    expect(clean("Tokyo in two days, Theo!")).toBe("Tokyo in two days, Theo!");
    expect(clean("Good evening, Theo! Ready for Tokyo?")).toBe("Ready for Tokyo?");
  });

  it("keeps one sentence, without quotes or emoji", () => {
    expect(clean('"How was Full body A this morning, Theo?"\n')).toBe("How was Full body A this morning, Theo?");
    expect(clean("Morning! \u{1F31E}")).toBeNull();
    expect(clean("")).toBeNull();
  });

  it("says where a date sits from now", () => {
    expect(relative(new Date("2026-11-27T07:00:00"), now, true)).toBe("earlier today");
    expect(relative(new Date("2026-11-28T12:00:00"), now, false)).toBe("tomorrow");
    expect(relative(new Date("2026-11-29T12:00:00"), now, false)).toBe("in 2 days");
  });

  it("names the part of the day", () => {
    expect([4, 9, 14, 19, 23].map(partOfDay)).toEqual(["night", "morning", "afternoon", "evening", "night"]);
  });
});
