// Logins (plan/47-logins.md): a session is kept sealed for its site's domains only, every login waits for the owner's
// Once, the session reaches the machine on its input only, a session that ran out is renewed from the Mac, and every
// site is taken out of the browser when the run ends.
import { describe, expect, it } from "vitest";
import { approvalLabel, loginAction, domainOf, sessionFor, siteOf, type Approval, type LoginSession } from "@egg/schema";
import type { Core } from "../src/core.ts";
import { forgetLogins, loginCall } from "../src/inside-login.ts";
import { Logins } from "../src/logins/logins.ts";
import { brief } from "../src/run/brief.ts";
import { appUses, helperApps } from "../src/run/app-access.ts";
import { decide, requestApproval } from "../src/store/approvals.ts";
import { getMeta } from "../src/store/sql.ts";
import { startRun } from "../src/store/runs.ts";
import { memoryDb, pip } from "./db.ts";

const NOW = new Date("2026-12-06T10:00:00Z");
const cookie = (name: string, domain: string) => ({ name, value: `v-${name}`, domain, path: "/", expires: -1, httpOnly: true, secure: true, sameSite: "Lax" as const });
const SESSION: LoginSession = {
  cookies: [cookie("sid", ".shop.example"), cookie("cart", "www.shop.example"), cookie("SID", ".google.com")],
  origins: [{ origin: "https://www.shop.example", localStorage: [{ name: "token", value: "t" }] }, { origin: "https://accounts.google.com", localStorage: [{ name: "g", value: "x" }] }],
};

function logins(onStop?: () => Promise<void>) {
  const sealed: string[] = [];
  const stopped: string[] = [];
  let changes = 0;
  let now = NOW;
  const l = new Logins({
    sql: memoryDb(),
    changed: () => { changes++; },
    stop: async (helper, run) => { stopped.push(helper + "/" + run); await onStop?.(); },
    seal: async (name, value) => { sealed.push(value); return { iv: name, ct: `sealed:${sealed.length - 1}` }; },
    open: async (name, s) => (s.iv === name ? sealed[Number(s.ct.split(":")[1])] ?? null : null),
    now: () => now,
  });
  return { l, sealed, stopped, changes: () => changes, later: () => { now = new Date(now.getTime() + 60_000); } };
}

describe("a site", () => {
  it("is a bare host, and its cookies are its registrable domain's", () => {
    expect(siteOf("https://www.Amazon.fr/gp/cart")).toBe("amazon.fr");
    expect(siteOf("shop.co.uk")).toBe("shop.co.uk");
    expect(siteOf("192.168.1.1")).toBeNull();
    expect(siteOf("not a site")).toBeNull();
    expect(domainOf("www.shop.co.uk")).toBe("shop.co.uk");
    expect(domainOf("accounts.shop.example")).toBe("shop.example");
  });

  it("keeps only the cookies and page storage of its own domains, never another site's", () => {
    const kept = sessionFor(SESSION, ["shop.example"]);
    expect(kept.cookies.map((c) => c.name)).toEqual(["sid", "cart"]);
    expect(kept.origins.map((o) => o.origin)).toEqual(["https://www.shop.example"]);
  });
});

describe("the store", () => {
  it("seals the session under the site's own name and only ever shows the site, its domains and when", async () => {
    const { l, sealed } = logins();
    const state = await l.put("www.shop.example", { domains: ["shop.example"], session: SESSION });
    expect(state).toEqual({ logins: [{ site: "shop.example", domains: ["shop.example"], at: NOW.toISOString() }] });
    expect(JSON.parse(sealed[0]!).cookies.map((c: { name: string }) => c.name)).toEqual(["sid", "cart"]);
    expect(JSON.stringify(state)).not.toContain("v-sid");
    const opened = await l.open("shop.example");
    expect("session" in opened && opened.session.cookies).toHaveLength(2);
    expect((await l.revoke("shop.example")).logins).toEqual([]);
  });

  it("a background renewal cannot restore a removed login or replace a newer one", async () => {
    const { l, later } = logins();
    const snap = { domains: ["shop.example"], session: SESSION };
    await l.put("shop.example", snap);
    const renewing = l.find("shop.example")!.at;
    await l.revoke("shop.example");
    expect(await l.put("shop.example", { ...snap, renewing })).toHaveProperty("error");
    expect(l.find("shop.example")).toBeNull();
    later();
    await l.put("shop.example", snap);
    expect(await l.put("shop.example", { ...snap, renewing })).toHaveProperty("error");
  });

  it("keeps a run through repeated renewals but stops it when the owner changes accounts", async () => {
    const { l, stopped, changes } = logins();
    const site = "shop.example";
    const snap = { domains: [site], session: SESSION };
    await l.put(site, snap);
    const first = l.find(site)!.at;
    await l.open(site, { helper: "h_shop", run: "old", version: first });
    await l.put(site, { ...snap, renewing: first });
    const second = l.find(site)!.at;
    await l.put(site, { ...snap, renewing: second });
    expect(l.current(site)).toMatchObject({ binding: first, renewedFrom: second });
    expect(stopped).toEqual([]);
    await l.put(site, snap);
    const replacement = l.find(site)!;
    expect(replacement.binding).toBeUndefined();
    expect(replacement.at).not.toBe(first);
    expect(stopped).toEqual(["h_shop/old"]);
    await l.revoke(site);
    await l.put(site, snap);
    expect(l.find(site)!.at).not.toBe(replacement.at);
    expect(stopped).toEqual(["h_shop/old"]);
    expect(changes()).toBe(6);
  });

  it("never gives a Mac another Mac's renewal binding while a previous run is stopping", async () => {
    const site = "shop.example";
    const snap = { domains: [site], session: SESSION };
    const waiting = Promise.withResolvers<void>();
    const release = Promise.withResolvers<void>();
    let first = true;
    const { l } = logins(async () => {
      if (!first) return;
      first = false;
      waiting.resolve();
      await release.promise;
    });
    await l.put(site, snap);
    await l.open(site, { helper: "h_shop", run: "old" });
    const save = l.put(site, snap);
    await waiting.promise;
    const next = await l.put(site, snap);
    release.resolve();
    expect(next).toEqual(l.state());
    expect(await save).toMatchObject({ error: expect.stringContaining("changed") });
  });

  it("refuses what is not a sign-in, and replaces a site saved again", async () => {
    const { l, later } = logins();
    expect(await l.put("192.168.1.1", { domains: ["x.example"], session: SESSION })).toEqual({ error: "Not a site" });
    expect(await l.put("other.example", { domains: ["other.example"], session: SESSION })).toEqual({ error: "Not signed in" });
    await l.put("shop.example", { domains: ["shop.example"], session: SESSION });
    later();
    const again = await l.put("shop.example", { domains: ["shop.example"], session: SESSION });
    expect("logins" in again && again.logins).toEqual([{ site: "shop.example", domains: ["shop.example"], at: new Date(NOW.getTime() + 60_000).toISOString() }]);
  });
});

describe("the card a login raises", () => {
  it("is answered Once or Deny only, and never by a rule", () => {
    const sql = memoryDb();
    const card = requestApproval(sql, { run: "run_1", action: "Sign in to shop.example", detail: "", scheduled: false }, NOW);
    expect(card).toMatchObject({ onceOnly: true });
    expect(decide(sql, card.id, "always", NOW)).toMatchObject({ approval: { status: "once" } });
    expect(requestApproval(sql, { run: "run_1", action: "Sign in to shop.example", detail: "", scheduled: false }, NOW).status).toBe("waiting");
  });
});

/** A hatchling's object with a run going, the Hub's logins the real store, a Mac that may renew, and a machine. */
async function signingIn(programs: number[] = [0], mac: { listening: boolean; renews: boolean } = { listening: true, renews: true }) {
  const { l, later, stopped } = logins();
  await l.put("shop.example", { domains: ["shop.example"], session: SESSION });
  const sql = memoryDb();
  startRun(sql, { id: "run_1", trigger: "manual", task: "Order boxes", base_commit: null }, NOW);
  sql.exec(`UPDATE runs SET status = 'running' WHERE id = 'run_1'`);
  const nudges: unknown[] = [];
  const hub = {
    login: (site: string) => l.current(site), loginOpen: (site: string, user: Parameters<Logins["open"]>[1]) => l.open(site, user), listening: () => mac.listening,
    nudge: async (n: { site: string }) => { nudges.push(n); if (mac.renews) { later(); await l.put(n.site, { domains: ["shop.example"], session: SESSION, renewing: l.find(n.site)!.at }); } },
  };
  const machine: { command: string[]; stdin?: string }[] = [];
  const core = {
    id: "h_shop", identity: () => ({ hatchling: { ...pip, scope: { ...pip.scope, internet: true } } }), sql, hub: () => hub, env: { HUB: { getByName: () => hub } }, log: () => undefined,
    machine: {
      running: true,
      withDisk: <T>(work: () => Promise<T>) => work(),
      run: async (command: string[], o: { stdin?: string }) => {
        machine.push({ command, stdin: o.stdin });
        if (command.includes("forget")) return { code: 0, out: "Signed out", err: "" };
        const code = programs.shift() ?? 0;
        return code === 0 ? { code, out: "Signed in to shop.example with 2 cookies.", err: "" } : { code, out: "", err: "Signed out" };
      },
    },
  } as unknown as Core;
  const cards: Approval[] = [];
  const ask = (action: string, detail: string) => { const c = requestApproval(sql, { run: "run_1", action, detail, scheduled: false }, NOW); cards.push(c); return c; };
  const call = (body: Record<string, unknown>) => loginCall(core, { ask, wait: async () => undefined }, body);
  return { sql, core, cards, machine, nudges, call, l, later, stopped };
}

describe("signing in from a run", () => {
  it("asks naming the site, then hands the session to the machine on its input only, once per yes", async () => {
    const s = await signingIn();
    expect(await s.call({ site: "nowhere.example" })).toEqual({ ok: false, error: "No login for nowhere.example. The owner signs in on it in Settings, Apps." });
    expect(await s.call({ site: "https://www.shop.example" })).toMatchObject({ ok: false, ask: { action: "Sign in to shop.example", detail: "Saved 2026-12-06", onceOnly: true } });
    const id = s.cards[0]!.id;
    expect(await s.call({ site: "shop.example", approval: id })).toMatchObject({ ask: { status: "waiting" } });
    expect(s.machine).toHaveLength(0);
    decide(s.sql, id, "once", NOW);
    expect(await s.call({ site: "shop.example", approval: id })).toEqual({ ok: true, opened: "Signed in to shop.example with 2 cookies." });
    expect(s.machine[0]!.command.join(" ")).not.toContain("v-sid");
    expect(JSON.parse(s.machine[0]!.stdin!)).toMatchObject({ site: "shop.example", session: { cookies: [{ name: "sid" }, { name: "cart" }] } });
    expect(await s.call({ site: "shop.example", approval: id })).toEqual({ ok: false, error: "That login was used already. Ask again for another." });
  });

  it("revokes the saved session and stops only the latest run that received it", async () => {
    const { l, stopped } = await signingIn();
    const site = "shop.example";
    await l.open(site, { helper: "h_shop", run: "old" });
    await l.open(site, { helper: "h_shop", run: "new" });
    await l.revoke(site);
    expect(stopped).toEqual(["h_shop/new"]);
    expect(await l.open(site)).toMatchObject({ error: expect.stringContaining("No login") });
  });

  it("requires new approval if the saved account changes before opening", async () => {
    const s = await signingIn();
    const site = "shop.example";
    await s.call({ site });
    const id = s.cards[0]!.id;
    decide(s.sql, id, "once", NOW);
    await s.l.revoke(site);
    s.later();
    await s.l.put(site, { domains: [site], session: SESSION });
    expect(await s.call({ site, approval: id })).toMatchObject({ ok: false, error: expect.stringContaining("changed") });
    expect(await s.call({ site, renew: true })).toMatchObject({ ok: false });
    expect(s.machine).toHaveLength(0);
    expect(await s.call({ site })).toMatchObject({ ask: { status: "waiting" } });
  });

  it("refuses a deny, and a yes raised for another site", async () => {
    const s = await signingIn();
    await s.call({ site: "shop.example" });
    decide(s.sql, s.cards[0]!.id, "deny", NOW, "Not today");
    expect(await s.call({ site: "shop.example", approval: s.cards[0]!.id })).toEqual({ ok: false, error: "denied\nThe owner added: Not today" });
    expect(await s.call({ site: "other.example", approval: s.cards[0]!.id })).toEqual({ ok: false, error: "That approval is not a login of this run" });
    expect(s.machine).toHaveLength(0);
  });

  it("renews a session that ran out from the owner's Mac, without a second card", async () => {
    const s = await signingIn([3, 0]);
    const appBindings = [{ kind: "site", id: "shop.example", at: NOW.toISOString() }];
    s.sql.exec("INSERT INTO work_queue(id,run,trigger,payload) VALUES('one','run_1','conversation',?)", JSON.stringify({ appBindings }));
    await s.call({ site: "shop.example" });
    expect(appUses(s.sql, "run_1")).toEqual([]);
    decide(s.sql, s.cards[0]!.id, "once", NOW);
    expect(await s.call({ site: "shop.example", approval: s.cards[0]!.id })).toMatchObject({ ok: true });
    expect(s.nudges).toEqual([{ type: "login", site: "shop.example" }]);
    expect(s.machine).toHaveLength(2);
    expect(await s.call({ site: "shop.example", renew: true })).toMatchObject({ ok: true });
    expect(appUses(s.sql, "run_1")).toEqual(appBindings);
    expect(s.l.find("shop.example")!.at).not.toBe(NOW.toISOString());
    expect(s.cards).toHaveLength(1);
  });

  it("checks the helper's hosts and exact requested account before asking", async () => {
    const s = await signingIn();
    const site = "shop.example";
    const restricted = { ...s.core, identity: () => ({ ...s.core.identity(), hatchling: pip }) };
    const ask = () => { throw Error("unexpected card"); };
    expect(await loginCall(restricted, { ask }, { site })).toMatchObject({ error: expect.stringContaining("access") });
    const appBindings = [{ kind: "site", id: site, at: "older" }];
    s.sql.exec("INSERT INTO work_queue(id,run,trigger,payload) VALUES('one','run_1','conversation',?)", JSON.stringify({ appBindings }));
    expect(await s.call({ site })).toMatchObject({ error: expect.stringContaining("changed") });
    expect(await s.call({ site: "mail.google.com" })).toMatchObject({ error: expect.stringContaining("access") });
    expect(s.cards).toEqual([]);
    expect(appUses(s.sql, "run_1")).toEqual([]);
  });

  it("never treats a newly saved Gmail account as a renewal of an earlier sign-in", async () => {
    const s = await signingIn([3, 0], { listening: true, renews: false });
    const site = "mail.google.com";
    const save = (value: string) => s.l.put(site, { domains: ["google.com"], session: {
      cookies: [{ ...cookie("SID", ".google.com"), value }], origins: [],
    } });
    await save("first");
    const first = s.l.find(site)!.at;
    await s.call({ site });
    const id = s.cards[0]!.id;
    decide(s.sql, id, "once", NOW);
    const result = await loginCall(s.core, { ask: () => { throw Error("unexpected card"); }, wait: async () => {
      await s.l.revoke(site);
      expect(s.l.find(site)).toBeNull();
      await save("second");
    } }, { site, approval: id });
    expect(result).toMatchObject({ ok: false, error: expect.stringContaining("changed") });
    expect(s.l.find(site)!.at).not.toBe(first);
    expect(s.machine).toHaveLength(1);
    expect(s.machine[0]!.stdin).toContain("first");
    expect(await s.call({ site })).toMatchObject({ ask: { status: "waiting" } });
    const next = s.cards[1]!.id;
    decide(s.sql, next, "once", NOW);
    expect(await s.call({ site, approval: next })).toMatchObject({ ok: true });
    expect(s.machine[1]!.stdin).toContain("second");
    expect(s.machine[1]!.stdin).not.toContain("first");
  });

  it("asks the owner when the Mac is away, and renewing needs a login first", async () => {
    const s = await signingIn([3], { listening: false, renews: false });
    expect(await s.call({ site: "shop.example", renew: true })).toEqual({ ok: false, error: "Run egg-login shop.example first." });
    await s.call({ site: "shop.example" });
    decide(s.sql, s.cards[0]!.id, "once", NOW);
    expect(await s.call({ site: "shop.example", approval: s.cards[0]!.id })).toMatchObject({ ok: false, error: expect.stringContaining("Ask the owner with egg-approve") });
    expect(s.nudges).toHaveLength(0);
    expect(appUses(s.sql, "run_1")).toEqual([]);
  });

  it("takes every site out of the browser when the run ends, and the next run asks again", async () => {
    const s = await signingIn();
    await s.call({ site: "shop.example" });
    decide(s.sql, s.cards[0]!.id, "once", NOW);
    await s.call({ site: "shop.example", approval: s.cards[0]!.id });
    await forgetLogins(s.core);
    const forget = s.machine.at(-1)!;
    expect(forget.command).toContain("forget");
    expect(JSON.parse(forget.stdin!)).toEqual({ logins: [{ site: "shop.example", domains: ["shop.example"], origins: ["https://www.shop.example"] }] });
    expect(getMeta(s.sql, "logins.open")).toEqual([]);
    expect(await s.call({ site: "shop.example", renew: true })).toEqual({ ok: false, error: "Run egg-login shop.example first." });
  });
});

describe("a yes covers the conversation it was given in", () => {
  /** Ends the run that is going and starts the next, asked in `scope`, at `at`. Cards are raised by the run going. */
  const next = (s: Awaited<ReturnType<typeof signingIn>>, id: string, scope: string | null, at: Date) => {
    s.sql.exec(`UPDATE runs SET status = 'done' WHERE status != 'done'`);
    startRun(s.sql, { id, trigger: "conversation", task: "Order boxes", base_commit: null, scope }, at);
    s.sql.exec(`UPDATE runs SET status = 'running' WHERE id = ?`, id);
    const cards: Approval[] = [];
    const ask = (action: string, detail: string) => { const c = requestApproval(s.sql, { run: id, action, detail, scheduled: false }, at); cards.push(c); return c; };
    return { cards, call: (body: Record<string, unknown>) => loginCall(s.core, { ask, wait: async () => undefined, now: () => at }, body) };
  };
  const later = (minutes: number) => new Date(NOW.getTime() + minutes * 60_000);

  it("opens the site in the next run of the same conversation without a second card, and says so on the card", async () => {
    const s = await signingIn();
    const first = next(s, "run_a", "thread_1", NOW);
    expect(await first.call({ site: "shop.example" })).toMatchObject({ ask: { detail: "Saved 2026-12-06. Covers this conversation for 2 hours" } });
    decide(s.sql, first.cards[0]!.id, "once", NOW);
    expect(await first.call({ site: "shop.example", approval: first.cards[0]!.id })).toMatchObject({ ok: true });
    await forgetLogins(s.core);

    const second = next(s, "run_b", "thread_1", later(30));
    expect(await second.call({ site: "shop.example" })).toEqual({ ok: true, opened: "Signed in to shop.example with 2 cookies." });
    expect(second.cards).toHaveLength(0);
    // The session is put in again, on its input only, and a signed-out page may be renewed in this run too.
    expect(JSON.parse(s.machine.at(-1)!.stdin!)).toMatchObject({ site: "shop.example" });
    expect(await second.call({ site: "shop.example", renew: true })).toMatchObject({ ok: true });
  });

  it("asks again in another conversation, for another site, after two hours, and in work nobody asked in a conversation", async () => {
    const s = await signingIn();
    const first = next(s, "run_a", "thread_1", NOW);
    await first.call({ site: "shop.example" });
    decide(s.sql, first.cards[0]!.id, "once", NOW);
    await first.call({ site: "shop.example", approval: first.cards[0]!.id });

    expect(await next(s, "run_b", "thread_2", later(5)).call({ site: "shop.example" })).toMatchObject({ ask: { status: "waiting" } });
    expect(await next(s, "run_c", null, later(6)).call({ site: "shop.example" })).toMatchObject({ ask: { status: "waiting", detail: "Saved 2026-12-06" } });
    expect(await next(s, "run_d", "thread_1", later(121)).call({ site: "shop.example" })).toMatchObject({ ask: { status: "waiting" } });
    expect(await next(s, "run_e", "thread_1", later(7)).call({ site: "bank.example" })).toMatchObject({ ok: false, error: "No login for bank.example. The owner signs in on it in Settings, Apps." });
  });

  it("cannot reuse a yes for a different account even when the approval and replacement share a timestamp", async () => {
    const s = await signingIn();
    const site = "shop.example";
    const first = next(s, "run_a", "thread_1", later(1));
    await first.call({ site });
    decide(s.sql, first.cards[0]!.id, "once", later(1));
    s.later();
    await s.l.put(site, { domains: [site], session: SESSION });
    expect(s.l.find(site)!.at).toEqual(first.cards[0]!.at);
    expect(await next(s, "run_b", "thread_1", later(2)).call({ site })).toMatchObject({ ask: { status: "waiting" } });
  });

  it("is not covered by a card left unanswered or a deny, and is by a yes the run that asked never lived to use", async () => {
    const s = await signingIn();
    const first = next(s, "run_a", "thread_1", NOW);
    await first.call({ site: "shop.example" });
    expect(await next(s, "run_b", "thread_1", later(1)).call({ site: "shop.example" })).toMatchObject({ ask: { status: "waiting" } });
    decide(s.sql, first.cards[0]!.id, "deny", NOW);
    expect(await next(s, "run_c", "thread_1", later(2)).call({ site: "shop.example" })).toMatchObject({ ask: { status: "waiting" } });
    const fourth = next(s, "run_d", "thread_1", later(3));
    await fourth.call({ site: "shop.example" });
    decide(s.sql, fourth.cards[0]!.id, "once", later(3));
    expect(await next(s, "run_e", "thread_1", later(4)).call({ site: "shop.example" })).toMatchObject({ ok: true });
  });
});

describe("the brief", () => {
  it("shares current connection facts but only lists usable sites and direct actions for this task", () => {
    const input = { hatchling: pip, run: "run_a", task: null, now: NOW, digest: null, rejections: [], memory: "", vault: [] };
    const login = (site: string) => ({ site, at: NOW.toISOString(), domains: [site] });
    const limited = { ...pip, scope: { ...pip.scope, internet: false as const } };
    expect(brief(input)).not.toContain("egg-login");
    const restricted = brief({ ...input, hatchling: limited, access: helperApps(limited, { connections: [], logins: [login("mail.google.com"), login("private.example")] }, "") });
    expect(restricted).toContain("Gmail is connected through a saved website sign-in");
    expect(restricted).toContain(NOW.toISOString());
    expect(restricted).not.toMatch(/private\.example|site_open|egg-login/);
    const partial = brief({ ...input, access: helperApps(pip, { connections: [{ slug: "tracker", name: "Tracker", state: "on", how: "link", at: NOW.toISOString() }] }, "") });
    expect(partial).toContain("Direct actions available for this task in tracker");
    expect(partial).toContain("Saved website sign-ins could not be checked");
    expect(brief({ ...input, access: helperApps(pip, {}, "") })).toContain("Direct app connections could not be checked");
    const free = { ...pip, scope: { ...pip.scope, internet: true as const } };
    const text = brief({ ...input, hatchling: free, access: helperApps(free, { connections: [], logins: [login("shop.example"), login("bank.example")] }, "Visit shop.example and bank.example") });
    expect(text).toContain("egg-login <site>");
    expect(text).toContain("Saved sign-ins for this task: shop.example, bank.example");
    expect(text).toContain("Never type the owner's password");
    expect(text).toContain("once for a conversation");
  });
});

it("labels permission to use a saved Calendar session without changing the approval action", () => {
  const action = loginAction("calendar.google.com");
  expect(action).toBe("Sign in to calendar.google.com");
  expect(approvalLabel(action)).toBe("Use saved sign-in for calendar.google.com");
  expect(approvalLabel("Tracker: Create issue")).toBe("Tracker: Create issue");
});
