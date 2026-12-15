import { describe, expect, it } from "vitest";
import type { Definition, Hatchling } from "@egg/schema";
import { delegateReminder } from "../src/runs/brief.ts";
import { charterBrief } from "../src/runs/charter-brief.ts";
import { eggTools } from "../src/runs/tools.ts";
import { letGo } from "../src/hatchlings/profile.ts";
import { findHelpers, helpersTool, INLINE_ROSTER, othersOf, roster } from "../src/hatchlings/roster.ts";
import { Services } from "../src/services.ts";
import { newEgg } from "./fixture.ts";

const settings = { egg: "Test", agent: "fake" as const, ears: "local" as const, models: { voice: "", drawer: "", thinker: null, helper: null, judge: "", hear: "" }, sandbox: false };
const helper = (id: string, name: string, job: string, kind = "researcher", module?: string) => ({ id, name, job, kind, module, runs: "local", schedule: "manual", scope: { read: ["*"], write: ["*"], definition: false, internet: true }, approval: { auto: [], ask: [] }, budget: { tokensPerRun: 100000, runsPerDay: 10 }, createdBy: "h_first", why: "Test" }) as Hatchling;
const opal = { id: "h_first", kind: "first", job: "Talk with you, plan and build the app" } as Hatchling;
const defOf = (list: Hatchling[]) => ({ hatchlings: Object.fromEntries([opal, ...list].map((h) => [h.id, h])), egg: { modules: [{ id: "m_coffee", name: "Coffee shop" }] } }) as unknown as Definition;
const nameOf = (id: string) => id.slice(2);

describe("who is here", () => {
  it("reports shared app reads independently from website scope and changes", () => {
    const mail: Hatchling = { ...helper("h_mail", "Mail", "Read messages"), runs: "cloud+local",
      charter: { access: "Ask for app access.", levels: { "apps.read": "ask", signin: "ask" } } };
    const list = (h: Hatchling) => roster(defOf([h]), [h], nameOf);
    expect(list(mail)).toContain("apps.read do, apps.change ask, saved sites any");
    expect(charterBrief(mail, "")).toContain("read connected apps and use saved website sign-ins within their scope without asking again");
    expect(list({ ...mail, scope: { ...mail.scope, internet: false } })).toContain("saved sites none");
    expect(list({ ...mail, charter: { levels: { signin: "never" } } })).toContain("apps.read do, apps.change ask, saved sites none");
    expect(list({ ...mail, charter: { levels: { "apps.read": "never" } } })).toContain("apps.read never, apps.change ask, saved sites none");
  });

  it("lists each helper with its job up to the limit", () => {
    const def = defOf([helper("h_wren", "Wren", "Research coffee roasters"), helper("h_bean", "Bean", "Keep the coffee shop", "keeper", "m_coffee")]);
    const text = roster(def, othersOf(def, opal), nameOf);
    expect(text).toContain("h_wren (wren, researcher: Research coffee roasters)");
    expect(text).toContain("h_bean (bean, keeper of Coffee shop, m_coffee: Keep the coffee shop)");
    expect(othersOf(def, def.hatchlings.h_wren!).map((h) => h.id)).toEqual(["h_first", "h_bean"]);
  });

  it("past the limit lists names only and finds helpers by job", async () => {
    const many = Array.from({ length: INLINE_ROSTER + 5 }, (_, i) => helper(`h_r${i}`, `R${i}`, `Track topic number ${i}`));
    many.push(helper("h_tax", "Taxo", "Prepare the yearly tax return", "analyst"));
    const def = defOf(many);
    const text = roster(def, othersOf(def, opal), nameOf);
    expect(text).toMatch(/^26 here: /);
    expect(text).not.toContain("tax return");
    expect(text).toContain("with helpers");
    expect(findHelpers(def, othersOf(def, opal), "taxes for the year", nameOf)[0]!.id).toBe("h_tax");
    expect(await helpersTool(() => def, opal, nameOf).handler({ query: "tax" })).toBe("h_tax (tax, analyst: Prepare the yearly tax return)");
  });

  it("follows helpers that leave, and answers a gone id with who is here now", async () => {
    const s = new Services(await newEgg(), { settings, keys: {} } as never);
    await s.bus.arrive(helper("h_wren", "Wren", "Research coffee roasters") as never, true);
    await s.bus.arrive(helper("h_tidy", "Tidy", "Tidy the records", "tidier") as never, true);
    const first = s.egg.definition.hatchlings.h_first!;
    const tools = () => eggTools(s, { id: "r_test", hatchling: first, tree: null, origin: "chat" });
    expect(tools().find((t) => t.name === "delegate")!.description).toContain("Research coffee roasters");
    expect(delegateReminder(first, s.egg.definition, true, (id) => s.talks.name(id))).toContain("h_wren");

    await letGo(s, s.egg.definition.hatchlings.h_wren!);
    expect(tools().find((t) => t.name === "delegate")!.description).not.toContain("h_wren");
    expect(delegateReminder(first, s.egg.definition, true, (id) => s.talks.name(id))).not.toContain("h_wren");
    const reply = await tools().find((t) => t.name === "delegate")!.handler({ to: "h_wren", task: "Find roasters." });
    expect(reply).toMatch(/^No such helper here now/);
    expect(reply).toContain("h_tidy");
    expect(tools().some((t) => t.name === "helpers")).toBe(false);
  });
});
