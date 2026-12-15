import { describe, expect, it } from "vitest";
import { ACCESS_ROWS, accessWithin, Charter, charterOf, cloudAuto, type Hatchling, levelOf, levelsFrom, mergeCharters, rowOfAction, withAccess } from "../src/index.ts";

const helper = (over: Partial<Hatchling> = {}): Hatchling => ({ id: "h_a", name: "Pip", job: "Keep the garden", kind: "keeper", runs: "local", schedule: "manual", scope: { read: [], write: [], definition: false, internet: false }, approval: { auto: [], ask: [] }, budget: { tokensPerRun: 1000, runsPerDay: 1 }, createdBy: "h_first", why: "x", ...over } as Hatchling);

describe("a helper's charter", () => {
  it("has four texts, from its kind and job until the owner writes them", () => {
    const c = charterOf(helper({ approval: { auto: ["money"], ask: [] } }));
    expect(c.responsibility).toBe("Keep the garden");
    expect(c.access).toContain("On its own: add and change records, money fields, read connected apps, use saved website sign-ins.");
    expect(c.outcome).toMatch(/One finished step/);
    expect(c.levels["records.remove"]).toBe("ask");
    expect(c.levels.money).toBe("do");
    const own = charterOf(helper({ charter: Charter.parse({ outcome: "A table, nothing else." }) }));
    expect(own.outcome).toBe("A table, nothing else.");
    expect(charterOf(helper({ kind: "reviewer" })).levels["records.change"]).toBe("never");
  });

  it("reads an older file: its access levels are kept, its other parts fall to the kind", () => {
    const old = Charter.parse({ responsibility: { topics: ["Garden"], outside: [] }, access: { money: "do" }, outcome: { format: ["page"], size: "step", shape: [] } });
    expect(old).toEqual({ levels: { money: "do" } });
  });

  it("shares app reads and saved sign-ins without changing approvals for actions", () => {
    const old = { "apps.read": "ask", signin: "ask", "apps.change": "ask", pay: "ask" } as const;
    for (const charter of [undefined, { levels: old }, Charter.parse({ levels: old }), Charter.parse({ access: old })]) {
      const c = charterOf(helper({ charter }));
      expect(c.levels).toMatchObject({ "apps.read": "do", signin: "do", "apps.change": "ask", pay: "ask" });
      expect(c.access).toContain("Asks first: remove records, money fields, remove or retype structure, make changes in apps, pay");
    }
    expect(Charter.parse({ levels: old }).levels).toEqual({ "apps.change": "ask", pay: "ask" });
    expect(levelsFrom("keeper", old)).toEqual({});
    for (const row of ["apps.read", "signin"] as const) {
      expect(ACCESS_ROWS[row].levels).toEqual(["do", "never"]);
      expect(() => withAccess(helper(), row, "ask")).toThrow();
      const denied = helper({ charter: withAccess(helper(), row, "never") });
      expect(levelOf(denied, row)).toBe("never");
      expect(accessWithin(charterOf(helper()).levels, charterOf(denied).levels)).toEqual([row]);
      expect(mergeCharters(helper(), denied).levels[row]).toBe("never");
    }
  });

  it("keeps only levels unlike the kind, says a set row in own access text, and refuses a level a row does not offer", () => {
    const h = helper();
    expect(withAccess(h, "records.remove", "never").levels).toEqual({ "records.remove": "never" });
    expect(withAccess(h, "records.remove", "never").access).toBeUndefined();
    expect(withAccess({ ...h, charter: withAccess(h, "money", "do") }, "money", "ask").levels).toEqual({});
    expect(withAccess(helper({ charter: Charter.parse({ access: "Never touch money." }) }), "money", "do").access).toBe("Never touch money. Money fields: on its own.");
    expect(() => withAccess(h, "pay", "do")).toThrow();
  });

  it("keeps read levels unlike the kind, and a level a row does not offer asks", () => {
    expect(levelsFrom("keeper", { "records.change": "do", money: "never", pay: "do", post: "do" })).toEqual({ money: "never" });
    expect(levelsFrom("reviewer", { pay: "do", "records.change": "ask" })).toEqual({ "records.change": "ask" });
  });

  it("finds a newcomer freer than its requester, row by row", () => {
    const mine = charterOf(helper()).levels;
    expect(accessWithin(charterOf(helper({ charter: withAccess(helper(), "money", "do") })).levels, mine)).toEqual(["money"]);
    expect(accessWithin(charterOf(helper({ kind: "reviewer" })).levels, mine)).toEqual([]);
  });

  it("reads cloud cards by their action", () => {
    expect(rowOfAction("Use Gmail")).toBe("apps.read");
    expect(rowOfAction("Gmail: send a mail")).toBe("apps.change");
    expect(rowOfAction("Sign in to Amazon")).toBe("signin");
    expect(rowOfAction("Pay 12.00 USD at Shop")).toBe("pay");
    expect(rowOfAction("Take over screen: Chrome")).toBeNull();
  });

  it("lets a cloud proposal through only on a do row the owner or the file set", () => {
    expect(cloudAuto(helper(), "record.update")).toBe(false);
    expect(cloudAuto(helper({ approval: { auto: ["record.update"], ask: [] } }), "record.update")).toBe(true);
    expect(cloudAuto(helper({ charter: withAccess(helper(), "records.remove", "do") }), "record.delete")).toBe(true);
    expect(cloudAuto(helper({ approval: { auto: ["record.update"], ask: [] }, charter: withAccess(helper(), "records.change", "never") }), "record.update")).toBe(false);
  });

  it("merges two into both responsibilities and the stricter level per row", () => {
    const a = helper({ charter: { ...withAccess(helper(), "money", "do"), responsibility: "Garden beds." } });
    const b = helper({ id: "h_b", job: "Water plants.", charter: withAccess(helper(), "publish", "never") });
    const m = mergeCharters(a, b);
    expect(m.responsibility).toBe("Garden beds. Water plants.");
    expect(levelOf(helper({ charter: m }), "money")).toBe("ask");
    expect(levelOf(helper({ charter: m }), "publish")).toBe("never");
  });
});
