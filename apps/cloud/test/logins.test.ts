// Saved sign-ins are available on every eligible task. Session data reaches the machine only on stdin (E7, E9).
import { describe, expect, it } from "vitest";
import { approvalLabel, loginAction, domainOf, sessionFor, siteBinding, siteOf, type LoginSession } from "@egg/schema";
import type { Core } from "../src/core.ts";
import { forgetLogins, loginCall, openBoundSites } from "../src/inside-login.ts";
import { Logins } from "../src/logins/logins.ts";
import { brief } from "../src/run/brief.ts";
import { appUses, helperApps } from "../src/run/app-access.ts";
import { decide, requestApproval } from "../src/store/approvals.ts";
import { getMeta } from "../src/store/sql.ts";
import { setRun, startRun } from "../src/store/runs.ts";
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

describe("a manual or legacy sign-in card", () => {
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
    nudge: async (n: { site: string }) => {
      nudges.push(n);
      if (!mac.renews) return;
      later();
      const current = l.find(n.site)!;
      await l.put(n.site, { domains: current.domains, session: SESSION, renewing: current.at });
    },
  };
  let failCleanup = false;
  const machine: { command: string[]; stdin?: string }[] = [];
  const core = {
    id: "h_shop", identity: () => ({ hatchling: { ...pip, scope: { ...pip.scope, internet: true } } }), sql, hub: () => hub, env: { HUB: { getByName: () => hub } }, log: () => undefined,
    machine: {
      running: true,
      withDisk: <T>(work: () => Promise<T>) => work(),
      run: async (command: string[], o: { stdin?: string }) => {
        machine.push({ command, stdin: o.stdin });
        if (command.includes("forget")) return failCleanup ? { code: 1, out: "", err: "Browser busy" } : { code: 0, out: "Signed out", err: "" };
        const code = programs.shift() ?? 0;
        return code === 0 ? { code, out: "Opened", err: "" } : { code, out: "", err: code === 3 ? "Signed out" : "Browser busy" };
      },
    },
  } as unknown as Core;
  const call = (body: Record<string, unknown>) => loginCall(core, { wait: async () => undefined }, body);
  const bind = (...sites: string[]) => {
    const appBindings = sites.map(site => siteBinding(l.find(site)!));
    sql.exec("INSERT INTO work_queue(id,run,trigger,payload) VALUES('one','run_1','conversation',?)", JSON.stringify({ appBindings }));
    return appBindings;
  };
  const google = (site: string, value = site) => l.put(site, { domains: ["google.com"], session: {
    cookies: [{ ...cookie("SID", ".google.com"), value }], origins: [],
  } });
  return { sql, core, machine, nudges, call, l, stopped, bind, google, failCleanup: () => { failCleanup = true; } };
}

describe("opening a saved sign-in", () => {
  const site = "shop.example", gmail = "mail.google.com", calendar = "calendar.google.com";

  it("opens without a card, keeps credentials off commands and counts each site once", async () => {
    const s = await signingIn();
    expect(await s.call({ site: "nowhere.example" })).toMatchObject({ ok: false, error: expect.stringContaining("No login") });
    expect(await s.call({ site: "https://www.shop.example" })).toEqual({ ok: true, opened: "Opened" });
    expect(s.machine[0]!.command.join(" ")).not.toContain("v-sid");
    expect(JSON.parse(s.machine[0]!.stdin!)).toMatchObject({ site, session: { cookies: [{ name: "sid" }, { name: "cart" }] } });
    expect(await s.call({ site })).toMatchObject({ ok: true });
    expect(s.sql.exec("SELECT id FROM approvals")).toEqual([]);
    expect(appUses(s.sql, "run_1")).toEqual([siteBinding(s.l.find(site)!)]);
  });

  it("clears the browser and reopens for another helper, conversation and day", async () => {
    const s = await signingIn();
    expect(await s.call({ site })).toMatchObject({ ok: true });
    await forgetLogins(s.core);
    const forget = s.machine.at(-1)!;
    expect(forget.command).toContain("forget");
    expect(JSON.parse(forget.stdin!)).toEqual({ logins: [{ site, domains: [site], origins: ["https://www.shop.example"] }] });
    expect(getMeta(s.sql, "logins.open")).toEqual([]);
    setRun(s.sql, "run_1", { status: "done" });
    startRun(s.sql, { id: "run_2", trigger: "conversation", task: "Order boxes", scope: "thread_2", base_commit: null }, new Date(NOW.getTime() + 86400000));
    setRun(s.sql, "run_2", { status: "running" });
    s.core.id = "h_second";
    expect(await s.call({ site })).toMatchObject({ ok: true });
    expect(appUses(s.sql, "run_2")).toEqual([siteBinding(s.l.find(site)!)]);
    expect(s.sql.exec("SELECT id FROM approvals")).toEqual([]);
  });

  it("revokes the saved session and stops only the latest run that received it", async () => {
    const { l, stopped } = await signingIn();
    await l.open(site, { helper: "h_shop", run: "old" });
    await l.open(site, { helper: "h_shop", run: "new" });
    await l.revoke(site);
    expect(stopped).toEqual(["h_shop/new"]);
    expect(await l.open(site)).toMatchObject({ error: expect.stringContaining("No login") });
  });

  it("rejects stale retries of old prompts, including denied requests", async () => {
    const s = await signingIn();
    const card = requestApproval(s.sql, { run: "run_1", action: loginAction(site), detail: "", scheduled: false }, NOW);
    expect(await s.call({ site, approval: card.id })).toMatchObject({ ok: false });
    decide(s.sql, card.id, "deny", NOW, "Not today");
    expect(await s.call({ site, approval: card.id })).toEqual({ ok: false, error: "denied\nThe owner added: Not today" });
    expect(s.machine).toHaveLength(0);
  });

  it("requires the same account on an unbound run after use as on a bound one before use", async () => {
    for (const bound of [true, false]) {
      const s = await signingIn();
      if (bound) s.bind(site);
      else expect(await s.call({ site })).toMatchObject({ ok: true });
      await s.l.revoke(site);
      expect(await s.call({ site })).toMatchObject({ ok: false });
      await s.l.put(site, { domains: [site], session: SESSION });
      for (const renew of [true, false]) expect(await s.call({ site, renew })).toMatchObject({ ok: false, error: expect.stringContaining("changed") });
      expect(s.machine).toHaveLength(bound ? 0 : 1);
      expect(s.nudges).toEqual([]);
    }
  });

  it("honors host access, Never and the task's selected routes", async () => {
    const s = await signingIn();
    const identity = s.core.identity();
    for (const hatchling of [pip, ...["apps.read", "signin"].map(row => ({ ...identity.hatchling, charter: { levels: { [row]: "never" as const } } }))]) {
      const restricted = { ...s.core, identity: () => ({ ...identity, hatchling }) };
      expect(await loginCall(restricted, {}, { site })).toMatchObject({ error: expect.stringContaining("access") });
    }
    await s.google(gmail);
    s.bind(site);
    expect(await s.call({ site: gmail })).toMatchObject({ error: expect.stringContaining("access") });
    expect(s.machine).toHaveLength(0);
    expect(appUses(s.sql, "run_1")).toEqual([]);
  });

  it("renews automatically or on request without changing the selected account", async () => {
    const s = await signingIn([3, 0]);
    const bindings = s.bind(site);
    expect(await s.call({ site })).toMatchObject({ ok: true });
    expect(s.nudges).toEqual([{ type: "login", site }]);
    expect(s.machine).toHaveLength(2);
    expect(await s.call({ site, renew: true })).toMatchObject({ ok: true });
    expect(appUses(s.sql, "run_1")).toEqual(bindings);
    expect(s.l.find(site)!.at).not.toBe(NOW.toISOString());
    expect(s.sql.exec("SELECT id FROM approvals")).toEqual([]);
    const first = await signingIn();
    expect(await first.call({ site, renew: true })).toMatchObject({ ok: true });
    expect(first.nudges).toEqual([{ type: "login", site }]);
  });

  it("never treats a manually replaced Gmail account as a renewal", async () => {
    const s = await signingIn([3, 0], { listening: true, renews: false });
    await s.google(gmail, "first");
    s.bind(gmail);
    const result = await loginCall(s.core, { wait: async () => {
      await s.l.revoke(gmail);
      await s.google(gmail, "second");
    } }, { site: gmail });
    expect(result).toMatchObject({ ok: false, error: expect.stringContaining("changed") });
    expect(await s.call({ site: gmail })).toMatchObject({ ok: false });
    expect(s.machine).toHaveLength(1);
    expect(s.machine[0]!.stdin).toContain("first");
    expect(JSON.parse(s.machine[0]!.stdin!).path).toBe("/mail/u/0/");
    expect(appUses(s.sql, "run_1")).toEqual([]);
  });

  it("distinguishes unavailable renewal, browser failure and Google verification", async () => {
    for (const listening of [true, false]) {
      const s = await signingIn([3], { listening, renews: false });
      expect(await s.call({ site })).toMatchObject({ ok: false, error: expect.stringMatching(/Mac could not renew(?!.*Sign in again)/) });
      expect(s.nudges).toHaveLength(listening ? 1 : 0);
      expect(appUses(s.sql, "run_1")).toEqual([]);
    }
    for (const [code, message] of [[1, "Browser busy"], [3, "Google still requires verification"]] as const) {
      const s = await signingIn([3, code]);
      await s.google(gmail);
      expect(await s.call({ site: gmail })).toMatchObject({ ok: false, error: expect.stringContaining(message) });
      expect(s.nudges).toHaveLength(1);
      expect(appUses(s.sql, "run_1")).toEqual([]);
    }
  });

  it("preopens only selected sites during startup, one per cookie domain, then switches on explicit open", async () => {
    const s = await signingIn();
    await s.google(gmail);
    await s.google(calendar);
    await s.google("drive.google.com");
    const [mail, cal, shop] = s.bind(gmail, calendar, site);
    await expect(openBoundSites(s.core, "run_1")).rejects.toThrow("ended");
    setRun(s.sql, "run_1", { status: "starting" });
    expect(await s.call({ site })).toMatchObject({ ok: false });
    await openBoundSites(s.core, "run_1");
    expect(s.machine.map(m => JSON.parse(m.stdin!).site)).toEqual([gmail, site]);
    expect(appUses(s.sql, "run_1")).toEqual([mail, shop]);
    setRun(s.sql, "run_1", { status: "running" });
    expect(await s.call({ site: calendar })).toMatchObject({ ok: true });
    expect(s.machine.map(m => m.command.at(-1))).toEqual(["open", "open", "forget", "open"]);
    expect(JSON.parse(s.machine[2]!.stdin!)).toMatchObject({ logins: [{ site: gmail }] });
    expect(JSON.parse(s.machine[3]!.stdin!)).toMatchObject({ site: calendar, path: "/calendar/u/0/r" });
    expect(appUses(s.sql, "run_1")).toEqual([mail, shop, cal]);
    await forgetLogins(s.core);
    expect(JSON.parse(s.machine.at(-1)!.stdin!)).toMatchObject({ logins: [{ site }, { site: calendar }] });
  });

  it("never sends a second account when clearing the overlapping session fails", async () => {
    const s = await signingIn();
    await s.google(gmail);
    await s.google(calendar);
    await s.call({ site: gmail });
    s.failCleanup();
    expect(await s.call({ site: calendar })).toMatchObject({ ok: false, error: expect.stringContaining("Browser busy") });
    expect(s.machine.map(m => m.command.at(-1))).toEqual(["open", "forget"]);
    expect(getMeta(s.sql, "logins.open")).toMatchObject([{ site: gmail }]);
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
    expect(text).toContain("Never ask for a password or type one");
    expect(text).toContain("without approval");
  });
});

it("labels permission to use a saved Calendar session without changing the approval action", () => {
  const action = loginAction("calendar.google.com");
  expect(action).toBe("Sign in to calendar.google.com");
  expect(approvalLabel(action)).toBe("Use saved sign-in for calendar.google.com");
  expect(approvalLabel("Tracker: Create issue")).toBe("Tracker: Create issue");
});
