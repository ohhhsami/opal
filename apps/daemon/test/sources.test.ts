// Retired app triggers can be kept while editing an old routine, but never created or fired.
import { describe, expect, it } from "vitest";
import { Routine, runsOnItsOwn, withoutAppTriggers } from "@egg/schema";
import { shapeRoutine } from "../src/hatchlings/profile.ts";
import { first, newEgg } from "./fixture.ts";

describe("retired app events", () => {
  it("keeps the saved trigger inert and preserves unrelated schedules", async () => {
    const egg = await newEgg();
    try {
      const h = first(egg);
      const legacy = { id: "w_mail", kind: "app" as const, source: "composio", app: "gmail", event: "GMAIL_NEW_GMAIL_MESSAGE", name: "New mail" };
      const routine = Routine.parse({ id: "r_mail", name: "Mail", do: "File new mail", when: [legacy] });
      const input = { name: routine.name, do: routine.do, when: [{ kind: "app" as const, id: legacy.id }] };
      expect(() => shapeRoutine(h, input)).toThrow("retired");
      const kept = shapeRoutine(h, { ...input, id: routine.id }, routine);
      expect(kept.when).toEqual([legacy]);
      expect(runsOnItsOwn({ ...h, routines: [kept] })).toBe(false);
      const scheduled = shapeRoutine(h, { ...input, id: routine.id, when: [...input.when, { kind: "time", every: "daily 09:00" }] }, routine);
      const helper = { ...h, routines: [scheduled] };
      expect(runsOnItsOwn(helper)).toBe(true);
      expect(withoutAppTriggers(helper).routines?.[0]?.when).toEqual([scheduled.when[1]]);
      expect(helper.routines[0]?.when).toHaveLength(2);
      expect(shapeRoutine(h, { ...input, id: routine.id, when: [] }, routine).when).toEqual([]);
    } finally { await egg.close(); }
  });
});
