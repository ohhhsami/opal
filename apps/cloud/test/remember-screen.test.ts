// Exercise the worker's handoff to the real login store. Each task gets a clean browser (E7, E9).
import { siteBinding, type LoginSession } from "@egg/schema";
import { describe, expect, it } from "vitest";
import type { Core } from "../src/core.ts";
import { forgetLogins, loginCall, openBoundSites } from "../src/inside-login.ts";
import { Logins } from "../src/logins/logins.ts";
import { acceptVerification } from "../src/logins/verification.ts";
import { ACCESS_CHANGED, appUses } from "../src/run/app-access.ts";
import { siteChallenge } from "../src/run/site-challenge.ts";
import { decide, listApprovals } from "../src/store/approvals.ts";
import { openedLogins } from "../src/store/browser-logins.ts";
import { endRun, setRun, startRun } from "../src/store/runs.ts";
import { open, seal } from "../src/vault-crypto.ts";
import { memoryDb, pip } from "./db.ts";

const site = "mail.google.com";
const account = "a".repeat(64);
const session = (value: string, googleAccount = account): LoginSession => ({
  googleAccount, origins: [],
  cookies: [{ name: "sample", value, domain: ".google.com", path: "/", expires: -1, httpOnly: true, secure: true, sameSite: "Lax" }],
});

async function worker() {
  const sql = memoryDb();
  const logins = new Logins({
    sql: memoryDb(), now: () => new Date(), changed: () => {}, stop: async () => {},
    seal: (name, text) => seal("test-only", name, text), open: (name, data) => open("test-only", name, data),
  });
  await logins.put(site, { domains: ["google.com"], session: session("mac") });
  const appBindings = [siteBinding(logins.find(site)!)];
  const hub = {
    login: logins.current.bind(logins), loginOpen: logins.open.bind(logins),
    loginRemember: logins.remember.bind(logins), loginForgetVerified: logins.forgetVerified.bind(logins),
    listening: async () => false,
  };
  const events: string[] = [];
  const browser = {
    mac: 3, verified: 0, check: 0, tickets: [] as string[],
    capture: async (ticket: string) => { expect(acceptVerification(core, ticket, session("verified"))).toBe(true); },
  };
  const core = {
    id: pip.id, sql, hub: () => hub, background: () => {}, log: () => {},
    identity: () => ({ hatchling: { ...pip, scope: { ...pip.scope, internet: true } } }),
    machine: {
      running: true, withDisk: <T>(work: () => Promise<T>) => work(),
      run: async (args: string[], { stdin }: { stdin: string }) => {
        const input = JSON.parse(stdin);
        const command = args.at(-1);
        const result = (code: number) => ({ code, out: "", err: "" });
        if (command === "forget") {
          expect(input.logins).toMatchObject([{ site }]);
          events.push("forget");
          return result(0);
        }
        expect(input).toMatchObject({ site, path: "/mail/u/0/" });
        if (command === "open") {
          expect(input).not.toHaveProperty("ticket");
          const value = input.session.cookies[0].value;
          events.push(value);
          return result(value === "mac" ? browser.mac : browser.verified);
        }
        expect(command).toBe("check");
        expect(input.googleAccount).toBe(account);
        events.push(input.ticket ? "capture" : "check");
        if (input.ticket) {
          browser.tickets.push(input.ticket);
          await browser.capture(input.ticket);
        }
        return result(browser.check);
      },
    },
  } as unknown as Core;
  const start = (id: string) => {
    startRun(sql, { id, trigger: "conversation", task: "Check Gmail", base_commit: null }, new Date());
    sql.exec("INSERT INTO work_queue(id,run,trigger,payload) VALUES(?,?,'conversation',?)", id, id, JSON.stringify({ appBindings }));
    return openBoundSites(core, id);
  };
  const finish = async (id: string) => {
    await forgetLogins(core);
    expect(openedLogins(sql)).toEqual([]);
    endRun(sql, id, new Date());
  };
  expect(await start("first")).toBe(false);
  const card = siteChallenge(sql, "first")!;
  expect(card.remember).toBe(true);
  expect(await openBoundSites(core, "first")).toBe(false);
  expect(events).toEqual(["mac"]);
  expect(decide(sql, card.card, "once", new Date()).ok).toBe(true);
  return { core, sql, browser, events, appBindings, logins, start, finish, done: () => openBoundSites(core, "first") };
}

describe("remembering Google verification from the helper screen", () => {
  it("accepts one reply to Done, never captures on site_open and reuses the session after cleanup", async () => {
    const w = await worker();
    w.browser.capture = async ticket => {
      expect(acceptVerification(w.core, "wrong", session("wrong"))).toBe(false);
      expect(acceptVerification(w.core, ticket, session("verified"))).toBe(true);
      expect(acceptVerification(w.core, ticket, session("replay"))).toBe(false);
    };
    expect(await w.done()).toBe(true);
    expect(siteChallenge(w.sql, "first")).toBeFalsy();
    expect(acceptVerification(w.core, w.browser.tickets[0]!, session("late"))).toBe(false);
    setRun(w.sql, "first", { status: "running" });
    expect(await loginCall(w.core, {}, { site })).toMatchObject({ ok: true });
    await w.finish("first");
    expect(await w.start("second")).toBe(true);
    expect(appUses(w.sql, "second")).toEqual(w.appBindings);
    expect(listApprovals(w.sql)).toHaveLength(1);
    await w.finish("second");
    expect(w.events).toEqual(["mac", "capture", "check", "forget", "verified", "forget"]);
  });

  it("discards a stale verification and tries the original Mac session before asking again", async () => {
    const w = await worker();
    expect(await w.done()).toBe(true);
    await w.finish("first");
    w.browser.verified = 3;
    w.browser.mac = 0;
    expect(await w.start("second")).toBe(true);
    await w.finish("second");
    expect(await w.start("third")).toBe(true);
    expect(w.events).toEqual(["mac", "capture", "forget", "verified", "mac", "forget", "mac"]);
    expect(listApprovals(w.sql)).toHaveLength(1);
  });

  it("never saves an unmatched callback, even when the screen check succeeds", async () => {
    const w = await worker();
    w.browser.capture = async ticket => { acceptVerification(w.core, ticket, session("unmatched", "b".repeat(64))); };
    expect(await w.done()).toBe(true);
    await w.finish("first");
    expect(await w.start("second")).toBe(false);
    expect(w.events.at(-1)).toBe("mac");
  });

  it("requires another check on a wrong account and rejects the old ticket", async () => {
    const w = await worker();
    w.browser.check = 5;
    expect(await w.done()).toBe(false);
    expect(appUses(w.sql, "first")).toEqual([]);
    const card = siteChallenge(w.sql, "first")!;
    expect(decide(w.sql, card.card, "once", new Date()).ok).toBe(true);
    w.browser.check = 0;
    w.browser.capture = async ticket => {
      expect(acceptVerification(w.core, w.browser.tickets[0]!, session("late"))).toBe(false);
      expect(acceptVerification(w.core, ticket, session("verified"))).toBe(true);
    };
    expect(await w.done()).toBe(true);
    expect(w.browser.tickets).toHaveLength(2);
  });

  it("stops if Apps replaced the saved account during verification", async () => {
    const w = await worker();
    w.browser.capture = async ticket => {
      expect(acceptVerification(w.core, ticket, session("verified"))).toBe(true);
      await w.logins.put(site, { domains: ["google.com"], session: session("new", "b".repeat(64)) });
    };
    await expect(w.done()).rejects.toThrow(ACCESS_CHANGED);
    expect(appUses(w.sql, "first")).toEqual([]);
    expect(acceptVerification(w.core, w.browser.tickets[0]!, session("late"))).toBe(false);
  });
});
