import { describe, expect, it } from "vitest";
import type { Approval, SourceAction } from "@egg/schema";
import type { Core } from "../src/core.ts";
import { APP_CALLS, appCall, type Ask } from "../src/inside-apps.ts";
import { askApproval } from "../src/inside.ts";
import { appUses } from "../src/run/app-access.ts";
import { decide, getApproval, requestApproval, retireAccessApprovals } from "../src/store/approvals.ts";
import { startRun } from "../src/store/runs.ts";
import { setMeta } from "../src/store/sql.ts";
import { memoryDb, pip } from "./db.ts";

/** A hatchling's object with a run going, its Hub replaced by the stand-in. */
function object(ok = true) {
  const sql = memoryDb();
  startRun(sql, { id: "run_1", trigger: "manual", task: "Answer my mail", base_commit: null }, new Date());
  sql.exec(`UPDATE runs SET status = 'running' WHERE id = 'run_1'`);
  const ran: SourceAction[] = [];
  const actions: SourceAction[] = ["Send Email", "Fetch Emails", "Odd"].map(name => ({
    action: "mail." + name.toLowerCase().replace(" ", "_"), name, app: "mail", appName: "Mail",
    stamp: "v1", reads: name === "Fetch Emails", args: [], does: "",
  }));
  const hub = {
    appAccess: () => ({ connections: [{ slug: "mail", name: "Mail", how: "link", state: "on", at: "v1" }], logins: [] }),
    appActions: () => actions.slice(0, 2),
    appAction: (slug: string) => actions.find(a => a.action === slug),
    appRun: (a: SourceAction) => { ran.push(a); return { ok, data: ok ? "done" : "failed" }; },
  };
  const logged: string[] = [];
  const core = { identity: () => ({ hatchling: pip }), id: "h_mail", sql, hub: () => hub, env: { HUB: { getByName: () => hub } }, log: (_k: string, text: string) => void logged.push(text) } as unknown as Core;
  const cards: Approval[] = [];
  const ask: Ask = (action, detail) => { const c = requestApproval(sql, { run: "run_1", action, detail, scheduled: false }, new Date()); cards.push(c); return c; };
  return { sql, core, ask, cards, ran, actions, logged, call: (body: Record<string, unknown>) => appCall(core, ask, body) };
}

describe("a run acting in an app", () => {
  it("reads connected apps immediately and records successful use once", async () => {
    const o = object();
    const first = await o.call({ op: "run", action: "mail.fetch_emails", args: { query: "is:unread" } });
    expect(first).toEqual({ ok: true, data: "done" });
    expect(await o.call({ op: "run", action: "mail.fetch_emails", args: {} })).toMatchObject({ ok: true });
    expect(o.cards).toHaveLength(0);
    expect(o.ran).toHaveLength(2);
    expect(appUses(o.sql, "run_1")).toEqual([{ kind: "direct", id: "mail", at: "v1" }]);
    o.actions[1]!.stamp = "v2";
    expect(await o.call({ op: "run", action: "mail.fetch_emails" })).toMatchObject({ error: expect.stringContaining("changed") });
    expect(o.ran).toHaveLength(2);
  });

  it("respects Never even when the owner previously chose Always", async () => {
    const o = object();
    const owner = o.core.identity();
    o.core.identity = () => ({ ...owner, hatchling: { ...pip, charter: { levels: { "apps.read": "never", "apps.change": "never" } } } });
    o.sql.exec("INSERT INTO rules(action,at) VALUES('Use Mail', ?)", new Date().toISOString());
    o.sql.exec("INSERT INTO rules(action,at) VALUES('Mail: Send Email', ?)", new Date().toISOString());
    for (const action of ["mail.fetch_emails", "mail.send_email"])
      expect(await o.call({ op: "run", action })).toMatchObject({ error: expect.stringContaining("blocked") });
    expect(o.ran).toHaveLength(0);
  });

  it("does not auto-grant a freeform request with a read-like title", () => {
    const o = object();
    expect(askApproval(o.core, "Use Mail", "Submit a change")).toMatchObject({ status: "waiting" });
    expect(askApproval(o.core, "Sign in to shop.example", "New account")).toMatchObject({ status: "waiting" });
  });

  it("retires old pending access cards only, never approving or replaying them", async () => {
    const o = object();
    const prompt = (action: string) => requestApproval(o.sql, { action, detail: "", run: "run_1", scheduled: false }, new Date());
    const read = prompt("Use Mail"), site = prompt("Sign in to shop.example"), manual = prompt("Use Mail");
    setMeta(o.sql, "apps.approval." + read.id, JSON.stringify(["mail", "v1"]));
    setMeta(o.sql, "logins.version." + site.id, "v1");
    await o.call({ op: "run", action: "mail.send_email" });
    retireAccessApprovals(o.sql);
    for (const old of [read, site]) expect(getApproval(o.sql, old.id)?.status).toBe("expired");
    for (const held of [manual, o.cards[0]!]) expect(getApproval(o.sql, held.id)?.status).toBe("waiting");
    expect(await o.call({ op: "run", action: "mail.fetch_emails", approval: read.id })).toMatchObject({ ok: false });
    expect(o.ran).toEqual([]);
  });

  it("never counts failed reads, denied actions or discovery as use", async () => {
    const o = object(false);
    await o.call({ op: "list" });
    await o.call({ op: "find", app: "mail" });
    expect(await o.call({ op: "run", action: "mail.fetch_emails" })).toEqual({ ok: false, error: "failed" });
    await o.call({ op: "run", action: "mail.send_email" });
    const id = o.cards[0]!.id;
    decide(o.sql, id, "deny", new Date());
    expect(await o.call({ op: "run", action: "mail.send_email", approval: id })).toEqual({ ok: false, error: "denied" });
    expect(o.ran).toHaveLength(1);
    expect(appUses(o.sql, "run_1")).toEqual([]);
  });

  it("refuses a different route or version before asking", async () => {
    for (const appBindings of [[], [{ kind: "site", id: "mail", at: "v1" }], [{ kind: "direct", id: "mail", at: "old" }]]) {
      const o = object();
      o.sql.exec("INSERT INTO work_queue(id,run,trigger,payload) VALUES('one','run_1','conversation',?)", JSON.stringify({ appBindings }));
      expect(await o.call({ op: "run", action: "mail.fetch_emails" })).toMatchObject({ error: expect.stringContaining("changed") });
      expect(o.cards).toEqual([]);
      expect(appUses(o.sql, "run_1")).toEqual([]);
    }
  });

  it("asks before every change, shows the words, and spends each yes once", async () => {
    const o = object();
    const args = { recipient_email: "sam@example.com", subject: "Order", body: "Two boxes, please." };
    await o.call({ op: "run", action: "mail.send_email", args });
    expect(o.cards[0]).toMatchObject({ action: "Mail: Send Email" });
    expect(o.cards[0]!.detail).toContain("Two boxes, please.");
    decide(o.sql, o.cards[0]!.id, "once", new Date());
    expect(await o.call({ op: "run", action: "mail.send_email", args: { ...args, body: "Changed" }, approval: o.cards[0]!.id })).toMatchObject({ error: expect.stringContaining("changed") });
    expect(o.ran).toHaveLength(0);
    expect(await o.call({ op: "run", action: "mail.send_email", args, approval: o.cards[0]!.id })).toMatchObject({ ok: true });
    expect(await o.call({ op: "run", action: "mail.send_email", args, approval: o.cards[0]!.id })).toEqual({ ok: false, error: "That approval was used already. Ask again." });
    expect(await o.call({ op: "run", action: "mail.send_email", args })).toMatchObject({ ask: { status: "waiting" } });
    expect(o.ran).toHaveLength(1);
  });

  it("does not ask again for what the owner said Always to", async () => {
    const o = object();
    await o.call({ op: "run", action: "mail.send_email", args: {} });
    decide(o.sql, o.cards[0]!.id, "always", new Date());
    await o.call({ op: "run", action: "mail.send_email", args: {}, approval: o.cards[0]!.id });
    expect(await o.call({ op: "run", action: "mail.send_email", args: { subject: "again" } })).toMatchObject({ ok: true });
    expect(o.ran).toHaveLength(2);
  });

  it("does nothing when denied, says what the owner added, and will not take a yes for something else", async () => {
    const o = object();
    await o.call({ op: "run", action: "mail.send_email", args: {} });
    decide(o.sql, o.cards[0]!.id, "deny", new Date(), "Not to that address");
    expect(await o.call({ op: "run", action: "mail.send_email", args: {}, approval: o.cards[0]!.id })).toEqual({ ok: false, error: "denied\nThe owner added: Not to that address" });
    const other = requestApproval(o.sql, { run: "run_1", action: "sign in to shop.example", detail: "", scheduled: false }, new Date());
    decide(o.sql, other.id, "once", new Date());
    expect(await o.call({ op: "run", action: "mail.send_email", args: {}, approval: other.id })).toEqual({ ok: false, error: "That approval is for something else" });
    expect(o.ran).toHaveLength(0);
  });

  it("treats an action with no hint as a change, and stops at the most a run may do", async () => {
    const o = object();
    await o.call({ op: "run", action: "mail.odd" });
    expect(o.cards[0]!.action).toBe("Mail: Odd");
    decide(o.sql, o.cards[0]!.id, "always", new Date());
    o.sql.exec(`INSERT INTO meta (k, v) VALUES ('apps.n.run_1', ?)`, JSON.stringify(APP_CALLS));
    expect(await o.call({ op: "run", action: "mail.odd", approval: o.cards[0]!.id })).toEqual({ ok: false, error: `${APP_CALLS} app actions is the most for one run` });
  });

  it("lists and finds without asking, and refuses outside a run", async () => {
    const o = object();
    expect(await o.call({ op: "list" })).toMatchObject({ ok: true, apps: [{ app: "mail", name: "Mail", at: "v1" }], sites: [], facts: expect.stringContaining("Mail is connected") });
    expect(await o.call({ op: "find", app: "mail", query: "send" })).toMatchObject({ ok: true, actions: [{ action: "mail.send_email" }, { action: "mail.fetch_emails" }] });
    expect(await o.call({ op: "run", action: "mail.unknown" })).toEqual({ ok: false, error: "No action mail.unknown. Find it first." });
    expect(o.cards).toHaveLength(0);
    o.sql.exec(`UPDATE runs SET status = 'done'`);
    expect(await o.call({ op: "list" })).toEqual({ ok: false, error: "No run is going. App actions belong to a run." });
  });
});
