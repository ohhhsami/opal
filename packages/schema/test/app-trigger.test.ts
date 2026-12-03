import { describe, expect, it } from "vitest";
import { appTriggerOf, appTriggersOf, fitSettings, Hatchling, routinesOf, runsOnItsOwn, sourceFieldsError, triggerText, wantOf, webhookOf } from "../src/index.ts";

const base = {
  id: "h_prices", name: "Pip", job: "Keep supplier prices current", kind: "researcher", runs: "cloud+local",
  scope: { read: ["c_suppliers"], write: ["c_suppliers.f_price"], definition: false, internet: true },
  approval: { auto: ["record.update"], ask: ["record.delete"] }, budget: { tokensPerRun: 60000, runsPerDay: 1 },
  createdBy: "h_first", why: "Prices change more often than weekly",
};
const mail = { id: "w_mail", kind: "app", app: "gmail", event: "GMAIL_NEW_GMAIL_MESSAGE", name: "Gmail: New message", settings: { labelIds: "INBOX", unread: true, limit: 5 } };

describe("hatchling files from before app events", () => {
  it("still read: one from before routines, with a schedule and watches", () => {
    const old = Hatchling.parse({ ...base, schedule: "daily 07:00", watch: [{ id: "w_hook", kind: "webhook", name: "Supplier alert" }, { id: "w_rec", kind: "records", collections: ["c_suppliers"] }] });
    expect(routinesOf(old)).toMatchObject([{ id: "r_main", when: [{ kind: "time", every: "daily 07:00" }, { kind: "webhook", name: "Supplier alert" }, { kind: "records" }] }]);
    expect(appTriggersOf(old)).toEqual([]);
    expect(webhookOf(old, "w_hook")).not.toBeNull();
  });

  it("still read: one with routines and every earlier kind of trigger, and it is written back the same", () => {
    const file = { ...base, schedule: "manual", routines: [
      { id: "r_prices", name: "Check prices", do: "Check each supplier's price", when: [{ id: "w_morning", kind: "time", every: "weekdays 07:00" }, { id: "w_rec", kind: "records", collections: [] }, { id: "w_build", kind: "build" }] },
      { id: "r_sale", name: "Sale alert", do: "Read the alert", when: [{ id: "w_hook", kind: "webhook", name: "Supplier alert" }] },
    ] };
    const parsed = Hatchling.parse(file);
    expect(parsed.routines).toEqual(file.routines);
    expect(appTriggersOf(parsed)).toEqual([]);
  });
});

describe("an app trigger", () => {
  const h = Hatchling.parse({ ...base, routines: [
    { id: "r_mail", name: "Read mail", do: "File the new mail", when: [mail] },
    { id: "r_off", name: "Paused", do: "x", paused: true, when: [{ ...mail, id: "w_off" }] },
  ] });

  it("reads with its source filled in, and shows as its name", () => {
    const t = routinesOf(h)[0]!.when[0]!;
    expect(t).toEqual({ ...mail, source: "composio" });
    expect(triggerText(t, (c) => c)).toBe("Gmail: New message");
    expect(runsOnItsOwn(h)).toBe(true);
  });

  it("is found by its id, and a paused routine waits for none", () => {
    expect(appTriggerOf(h, "w_mail")).toMatchObject({ routine: { id: "r_mail" }, trigger: { app: "gmail" } });
    expect(appTriggerOf(h, "w_none")).toBeNull();
    expect(appTriggersOf(h).map((t) => t.id)).toEqual(["w_mail"]);
    // Settings go to the source in one order, whatever order the file has them in.
    expect(Object.keys(wantOf(appTriggersOf(h)[0]!).settings)).toEqual(["labelIds", "limit", "unread"]);
  });

  it("refuses a source Egg does not have, a secret-shaped extra key, and too many settings", () => {
    const one = (when: unknown) => Hatchling.safeParse({ ...base, routines: [{ id: "r_x", name: "X", do: "x", when: [when] }] }).success;
    expect(one(mail)).toBe(true);
    expect(one({ ...mail, source: "elsewhere" })).toBe(false);
    expect(one({ ...mail, apiKey: "ak_123" })).toBe(false);
    expect(one({ ...mail, settings: { nested: { a: 1 } } })).toBe(false);
    expect(one({ ...mail, settings: Object.fromEntries(Array.from({ length: 13 }, (_, i) => [`k${i}`, i])) })).toBe(false);
  });

  it("fits what was filled in to the event's fields", () => {
    const fields = [{ key: "repo", label: "Repository", type: "text" as const, required: true }, { key: "mine", label: "Only mine", type: "toggle" as const, required: false }, { key: "kind", label: "Kind", type: "choice" as const, options: ["a", "b"], required: false }];
    expect(fitSettings(fields, { repo: " egg ", mine: "true", kind: "", other: 1 })).toEqual({ repo: "egg", mine: true });
    expect(() => fitSettings(fields, {})).toThrow("Repository is missing");
    expect(() => fitSettings(fields, { repo: "egg", kind: "c" })).toThrow("Kind: a, b");
  });

  it("checks what the owner typed for a source's key", () => {
    expect(sourceFieldsError("composio", { key: "" })).toBe("API key is missing");
    expect(sourceFieldsError("composio", { key: "has spaces in it" })).toBe("API key does not look right");
    const fields = { key: "  ak_0123456789abcdef  ", extra: "x" };
    expect(sourceFieldsError("composio", fields)).toBeNull();
    expect(fields).toEqual({ key: "ak_0123456789abcdef" });
  });
});
