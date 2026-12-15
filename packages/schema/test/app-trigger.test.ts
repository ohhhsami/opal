import { describe, expect, it } from "vitest";
import { Hatchling, routinesOf, runsOnItsOwn, triggerText, webhookOf } from "../src/index.ts";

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
    expect(webhookOf(old, "w_hook")).not.toBeNull();
  });

  it("still read: one with routines and every earlier kind of trigger, and it is written back the same", () => {
    const file = { ...base, schedule: "manual", routines: [
      { id: "r_prices", name: "Check prices", do: "Check each supplier's price", when: [{ id: "w_morning", kind: "time", every: "weekdays 07:00" }, { id: "w_rec", kind: "records", collections: [] }, { id: "w_build", kind: "build" }] },
      { id: "r_sale", name: "Sale alert", do: "Read the alert", when: [{ id: "w_hook", kind: "webhook", name: "Supplier alert" }] },
    ] };
    const parsed = Hatchling.parse(file);
    expect(parsed.routines).toEqual(file.routines);
  });
});

it("keeps old app triggers readable and inactive, including when saved without a provider", () => {
  for (const trigger of [mail, { ...mail, source: "composio" }]) {
    const file = { ...base, routines: [{ id: "r_mail", name: "Read mail", do: "File the new mail", when: [trigger] }] };
    const h = Hatchling.parse(file);
    expect(h.routines).toEqual(file.routines);
    expect(triggerText(routinesOf(h)[0]!.when[0]!, c => c)).toBe("Gmail: New message (inactive)");
    expect(runsOnItsOwn(h)).toBe(false);
  }
});
