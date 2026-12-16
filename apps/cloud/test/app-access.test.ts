// A conversation enters through the cloud API and reaches a real run loop with a stand-in machine (E7–E9).
import { appConnectionFacts, type AppInventory } from "@egg/schema";
import { describe, expect, it } from "vitest";
import { handle, type Hooks } from "../src/api.ts";
import type { Core } from "../src/core.ts";
import { appCall } from "../src/inside-apps.ts";
import { matchRoute } from "../src/routes.ts";
import { loginCall } from "../src/inside-login.ts";
import { ACCESS_CHANGED, bindingsFor, helperApps, recordUse } from "../src/run/app-access.ts";
import { RunLoop } from "../src/run/loop.ts";
import { appendItem } from "../src/store/inbox.ts";
import { decide, listApprovals } from "../src/store/approvals.ts";
import { getRun } from "../src/store/runs.ts";
import { setMeta } from "../src/store/sql.ts";
import { memoryDb, pip } from "./db.ts";

const site = "mail.google.com";
const login = { site, at: "2026-12-09T07:00:00.000Z", domains: ["private.example"] };
const appBindings = [{ kind: "site" as const, id: site, at: login.at }];
const run = "run_example";
const hatchling = { ...pip, scope: { ...pip.scope, internet: true as const } };

function worker(inventory: AppInventory, partial = false, openCode = 0, checkCode = 0) {
  const sql = memoryDb();
  const writes = new Map<string, string>();
  const queued: Array<() => Promise<void>> = [];
  let starts = 0;
  const events: string[] = [];
  const hub = {
    appAccess: async () => { if (partial) throw Error("offline"); return inventory; },
    connections: async () => { throw Error("offline"); },
    logins: async () => ({ logins: inventory.logins }),
    login: async (site: string) => inventory.logins.find(l => l.site === site) ?? null,
    loginOpen: async (site: string) => ({ login: inventory.logins.find(l => l.site === site), session: { cookies: [], origins: [] } }),
    listening: async () => false,
    nudge: async () => {}, channelApproval: async () => {},
    wallet: async () => ({ cards: [] }), channel: async () => ({ paired: false }),
    listSecrets: async () => [], people: async () => null, modelProviders: async () => ["openai"],
  };
  const core = {
    sql, id: pip.id, object: pip.id, hub: () => hub, identity: () => ({ hatchling, agent: "codex", access: "key" }),
    env: { HUB: { getByName: () => hub } }, background: (work: () => Promise<void>) => queued.push(work),
    log: () => {}, after: async () => {},
    machine: {
      keepAwake: async () => {}, touch: () => {},
      state: { baseImage: null, backups: [] }, running: true, wake: async () => {}, run: async (argv: string[], opts?: { stdin: string }) => {
        const open = argv.at(-1) === "open";
        if (argv.at(-1) === "forget") events.push("cleared");
        if (argv.at(-1) === "check") {
          expect(JSON.parse(opts!.stdin)).toEqual({ site, path: "/mail/u/0/" });
          events.push("checked");
          return { code: checkCode, out: "", err: "" };
        }
        if (open) {
          const { site, path } = JSON.parse(opts!.stdin);
          events.push(site + path);
        }
        return { code: open ? openCode : 0, out: "Opened", err: "" };
      },
      withDisk: <T>(work: () => Promise<T>) => work(),
      write: async (path: string, text: string) => writes.set(path.split("/").at(-1)!, text),
      detach: async () => { events.push("started"); starts++; return 0; },
    },
  } as unknown as Core;
  const hooks = { loop: new RunLoop(core) } as Hooks;
  const call = (path: string, body?: unknown) => {
    const url = new URL("https://worker.test/h/" + pip.id + path);
    const request = new Request(url, body ? { method: "POST", body: JSON.stringify(body) } : {});
    return handle(matchRoute(request.method, url.pathname)!, request, url, core, hooks);
  };
  const ask = (body = {}) => call("/run?from=conversation", { task: "Check Gmail", operation: run, ...body });
  const launch = async () => { await queued.shift()!(); return writes.get("brief.md"); };
  const list = () => appCall(core, () => { throw Error("Unexpected approval"); }, { op: "list" });
  return { sql, call, ask, launch, list, events, reopen: () => loginCall(core, {}, { site }), tick: () => new RunLoop(core).tick(), starts: () => starts };
}

describe("a cloud helper and Apps", () => {
  it("starts with the shared facts and lists the same versions without exposing unrelated hosts", async () => {
    const connections: AppInventory["connections"] = [
      { slug: "tracker", name: "Tracker", how: "link", state: "on", at: "direct-v1" },
      { slug: "private", name: "private.example", how: "address", state: "on", at: "hidden", url: "https://private.example/api" },
    ];
    const logins = [login, { ...login, site: "unrelated.example" }];
    const w = worker({ connections, logins });
    const { facts } = appConnectionFacts(connections, logins, "Check Gmail");
    expect(await (await w.call("/state")).json()).toMatchObject({ appBindings: true });
    expect(await (await w.ask({ appBindings })).json()).toEqual({ run });
    const brief = await w.launch();
    expect(w.starts()).toBe(1);
    expect(await (await w.call("/runs/" + run)).json()).toMatchObject({ appUses: appBindings });
    expect(w.events).toEqual(["mail.google.com/mail/u/0/", "started"]);
    expect(brief).toContain("without approval");
    expect(brief).toContain(facts);
    expect(brief).not.toMatch(/private\.example|unrelated\.example|apps_find/);
    expect(await w.list()).toEqual({ ok: true, apps: [], sites: [{ site, at: login.at }], facts });
    logins.length = 0;
    expect(await w.list()).toMatchObject({ apps: [], sites: [], facts: expect.stringMatching(/No current connection.*Gmail/) });
  });

  it("stops before launching after a browser error", async () => {
    const w = worker({ connections: [], logins: [login] }, false, 1);
    await w.ask({ appBindings });
    await w.launch();
    expect(w.events).toEqual(["mail.google.com/mail/u/0/"]);
    expect(await (await w.call("/runs/" + run)).json()).toMatchObject({ appUses: [], siteProblem: { site, reason: "unverified" } });
  });

  it.each(["verified", "still signed out", "replaced", "declined"] as const)("keeps the Google page until the owner finishes (%s)", async mode => {
    const logins = [login];
    const w = worker({ connections: [], logins }, false, 3, mode === "still signed out" ? 3 : 0);
    await w.ask({ appBindings });
    await w.launch();
    await w.launch(); // Screen notification
    await w.tick(); // A new worker instance must not clear the browser.
    expect(await (await w.call("/state")).json()).toMatchObject({ status: "waiting-approval" });
    expect(await (await w.call("/runs/" + run)).json()).toMatchObject({ appUses: [] });
    const [card] = listApprovals(w.sql);
    expect(card!.action).toBe("Take over screen: Finish signing in to Gmail");
    expect(w.events).toEqual(["mail.google.com/mail/u/0/"]);
    if (mode === "replaced") logins[0] = { ...login, at: "new" };
    decide(w.sql, card!.id, mode === "declined" ? "deny" : "once", new Date());
    await w.tick();
    if (mode !== "declined") await w.launch();
    expect(w.starts()).toBe(mode === "verified" ? 1 : 0);
    if (mode === "verified") {
      expect(w.events).toEqual(["mail.google.com/mail/u/0/", "checked", "started"]);
      expect(await w.reopen()).toMatchObject({ ok: true });
      expect(w.events).toEqual(["mail.google.com/mail/u/0/", "checked", "started", "checked"]);
    }
    if (mode === "declined") expect(await (await w.call("/runs/" + run)).json()).toMatchObject({ siteProblem: { site, reason: "incomplete" } });
    if (mode === "still signed out") {
      expect(await (await w.call("/state")).json()).toMatchObject({ status: "waiting-approval" });
      expect(w.events).toEqual(["mail.google.com/mail/u/0/", "checked"]);
    }
    expect(await (await w.call("/runs/" + run)).json()).toMatchObject({ appUses: mode === "verified" ? appBindings : [] });
  });

  it("explicitly supersedes remembered access even when both stores are empty", async () => {
    const w = worker({ connections: [], logins: [] });
    setMeta(w.sql, "memory", "Gmail was connected");
    await w.ask();
    const brief = await w.launch();
    expect(brief).toMatch(/Gmail was connected[\s\S]*No current connection in Apps for .*Gmail/);
    expect(brief).not.toContain("site_open");
  });

  it("never presents an unavailable list as disconnected", async () => {
    const w = worker({ connections: [], logins: [login] }, true);
    await w.ask();
    const brief = await w.launch();
    expect(brief).toContain("Gmail is connected");
    expect(brief).toContain("incomplete");
    expect(brief).not.toContain("No current connection");
    expect(await w.list()).toMatchObject({ apps: null, sites: [{ site, at: login.at }] });
  });

  it("won't start after a replacement while queued or accept a replay under a different account", async () => {
    const inventory = { connections: [], logins: [login] };
    const w = worker(inventory);
    expect((await w.ask({ appBindings })).status).toBe(200);
    expect((await w.ask({ appBindings })).status).toBe(200);
    expect((await w.ask({ appBindings: [] })).status).toBe(409);
    expect((await w.call("/run", { task: "Read Gmail", appBindings })).status).toBe(400);
    expect((await w.ask({ appBindings: [{ ...appBindings[0], kind: "app" }] })).status).toBe(400);
    inventory.logins[0] = { ...login, at: "new" };
    expect(await w.launch()).toBeUndefined();
    expect(w.starts()).toBe(0);
    expect(getRun(w.sql, run)?.outcome).toContain(ACCESS_CHANGED);
  });

  it("preserves an explicitly selected private host through a paraphrase, subject to host scope", () => {
    const inventory = { connections: [], logins: [{ ...login, site: "shop.example" }] };
    const bound = [{ ...appBindings[0]!, id: "shop.example" }];
    expect(helperApps(hatchling, inventory, "Find the sender").sites).toEqual([]);
    expect(helperApps(hatchling, inventory, "Find the sender", bound, true).sites).toEqual([{ site: "shop.example", at: login.at }]);
    expect(() => helperApps(pip, inventory, "Find the sender", bound, true)).toThrow(ACCESS_CHANGED);
  });

  it("reports server-recorded uses only to the newer inbox and leaves legacy runs unstamped", async () => {
    const w = worker({ connections: [], logins: [login] });
    await w.ask({ appBindings });
    expect(bindingsFor(w.sql, run)).toEqual(appBindings);
    const result = async () => (await w.call("/runs/" + run)).json();
    expect(await result()).toMatchObject({ appUses: [] });
    recordUse(w.sql, run, appBindings[0]!);
    expect(await result()).toMatchObject({ appUses: appBindings });
    appendItem(w.sql, pip.id, { key: "k_example", run, baseCommit: null, kind: "finding", risk: "auto",
      payload: { title: "Mail", card: {} }, why: "Check Gmail", sources: [] }, new Date());
    expect(await (await w.call("/inbox?apps=1")).json()).toMatchObject({ items: [{ appBindings, appUses: appBindings }] });
    const legacy = await (await w.call("/inbox")).text();
    expect(legacy).not.toMatch(/appBindings|appUses/);
    w.sql.exec("DELETE FROM meta WHERE k = ?", "apps.uses." + run);
    expect(await result()).not.toHaveProperty("appUses");
  });
});
