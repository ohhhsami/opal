// Chat apps and apps with no cloud of one's own (plan/50-shared-reach.md): they go to the shared worker, behind a
// key this copy made, and nothing is asked of it before something is kept there. The worker is a stand-in.
import { Readable } from "node:stream";
import { copyId, COPY_KEY, SESSION_HEADER } from "@egg/schema";
import { describe, expect, it, vi } from "vitest";
import { switchCopy } from "../src/publish/network.ts";
import { loginRoutes } from "../src/cloud/logins.ts";
import { walletRoutes } from "../src/cloud/wallet.ts";
import { connectionRoutes } from "../src/cloud/connections.ts";
import type { Keys } from "../src/config.ts";
import { Router } from "../src/http/router.ts";
import { FakeDriver } from "../src/runs/fake.ts";
import { Services } from "../src/services.ts";
import { newEgg } from "./fixture.ts";

const base = { egg: "Test", agent: "fake" as const, ears: "live" as const, models: { voice: "", drawer: "", thinker: null, helper: null, judge: "", hear: "" }, sandbox: false };
const SHARED = "https://shared.test", OWN = "https://cloud.test";

async function world(keys: Keys) {
  const egg = await newEgg();
  const calls: { method: string; url: string; bearer: string; session: string | null; body: any }[] = [];
  const fetcher = (async (url: string, init: RequestInit) => {
    const path = new URL(url).pathname;
    calls.push({ session: new Headers(init.headers).get(SESSION_HEADER), method: init.method ?? "GET", url, bearer: String((init.headers as Record<string, string>)?.authorization ?? "").replace("Bearer ", ""), body: init.body ? JSON.parse(String(init.body)) : null });
    const body = path === "/logins" ? { logins: [{ site: "shop.example" }] } : path === "/wallet" ? { cards: [], payments: [] } : path === "/channels" ? { channels: [{ channel: "telegram", bot: "@opal_bot", paired: false, code: "1234", codeExpiresAt: null, link: null }, { channel: "email", bot: null, paired: false, code: null, codeExpiresAt: null, link: null }], main: null }
      : path === "/connections" ? { connections: [] } : path === "/catalog" ? { apps: [] }
      : path === "/people" ? { owner: "", contacts: [], waiting: [], recent: [], sentToday: 0 } : { ok: true, receipts: [] };
    return new Response(JSON.stringify(body), { headers: { "content-type": "application/json" } });
  }) as unknown as typeof fetch;
  const s = new Services(egg, { driver: new FakeDriver([{ say: "ok" }]), settings: base, keys, fetcher });
  return { s, calls };
}

async function ask(r: Router, method: string, url: string, body?: unknown) {
  const req = Object.assign(Readable.from(body === undefined ? [] : [Buffer.from(JSON.stringify(body))]), { url, method, headers: {} });
  let status = 0, text = "";
  const res = { writableEnded: false, headersSent: false, setHeader() { return this; }, writeHead(code: number) { status = code; this.headersSent = true; return this; }, end(t: string) { text = t; this.writableEnded = true; } };
  await r.handle(req as never, res as never);
  return { status, json: JSON.parse(text || "{}") };
}

describe("with no cloud of one's own", () => {
  it("has somewhere to keep a chat app, and asks the shared worker nothing until something is kept", async () => {
    const { s, calls } = await world({ networkUrl: SHARED });
    expect(s.reach).toMatchObject({ own: false, connected: true, begun: false });
    const phone = await s.phone.status();
    expect(phone).toMatchObject({ cloud: true, own: false, main: null });
    // Mail and calls need the owner's own account.
    expect(phone.channels.map((c) => c.channel)).toEqual(["telegram", "slack", "teams", "google-chat", "line", "sms"]);
    expect(s.keys.copyKey).toMatch(COPY_KEY);
    expect(phone.channels[0]!.hook).toBe(`${SHARED}/c/${await copyId(s.keys.copyKey!)}/channel/telegram`);
    expect(await s.phone.people.state()).toMatchObject({ contacts: [], waiting: [] });
    expect(await s.phone.people.ask(s.egg.definition.hatchlings.h_first!, "Ana", "hello")).toEqual({ ok: false, error: "No channel is connected." });
    expect(calls).toEqual([]);
  });

  it("keeps a chat app on the shared worker under this copy's key, with no cloud half", async () => {
    const { s, calls } = await world({ networkUrl: SHARED });
    const phone = await s.phone.connect("telegram", { token: "123:abc" });
    s.phone.close();
    const key = s.keys.copyKey!;
    expect(calls.map((c) => `${c.method} ${c.url}`)).toEqual([`PUT ${SHARED}/channels/telegram`, `POST ${SHARED}/channels/telegram/pair`, `GET ${SHARED}/channels`]);
    expect(calls.every((c) => c.bearer === key)).toBe(true);
    expect(s.reach.begun).toBe(true);
    expect(phone.channels.map((c) => c.channel)).toEqual(["telegram"]);
    expect(s.reach.socket()).toEqual({ url: "wss://shared.test/nudge", token: key });
    calls.length = 0;
    await s.phone.people.state();
    expect(calls.map((c) => `${c.method} ${new URL(c.url).pathname}`)).toEqual(["GET /people", "GET /people/receipts"]);
  });

  it("connects apps from Opal's catalog there too, and lists none before something is kept", async () => {
    const { s, calls } = await world({ networkUrl: SHARED });
    const r = new Router();
    connectionRoutes(r, () => s);
    expect((await ask(r, "GET", "/api/connections")).json).toEqual({ cloud: true, own: false, connections: [] });
    expect(calls).toEqual([]);
    expect((await ask(r, "GET", "/api/connections/catalog?q=lin")).status).toBe(200);
    expect(s.reach.begun).toBe(false);
    await ask(r, "POST", "/api/connections", { slug: "linear" });
    expect(s.reach.begun).toBe(true);
    await ask(r, "GET", "/api/connections");
    expect(calls.map((c) => `${c.method} ${c.url}`)).toEqual([`GET ${SHARED}/catalog?q=lin`, `POST ${SHARED}/connections`, `GET ${SHARED}/connections`]);
    expect(calls.every((c) => c.bearer === s.keys.copyKey)).toBe(true);
  });

  it("gives helpers computers there once signed in to Opal, as this copy and that account", async () => {
    const out = await world({ networkUrl: SHARED });
    expect(out.s.cloud).toMatchObject({ own: false, connected: false });
    await expect(out.s.cloud.call("GET", "/hatchlings/h_pip/state")).rejects.toThrow("Sign in to Opal first");
    const { s, calls } = await world({ networkUrl: SHARED, networkToken: "ses_test", networkAccount: { id: "acc_1", name: "Ana" } });
    expect(s.cloud).toMatchObject({ own: false, connected: true });
    expect(s.reach.computers).toBe(true);
    const at = s.cloud.at();
    expect(at.url).toBe(SHARED);
    expect(at.headers).toEqual({ authorization: `Bearer ${s.keys.copyKey}`, [SESSION_HEADER]: "ses_test" });
    expect(s.reach.begun).toBe(false);
    await s.cloud.call("POST", "/hatchlings/h_pip/provision", {});
    expect(calls.map((c) => `${c.method} ${c.url}`)).toEqual([`POST ${SHARED}/hatchlings/h_pip/provision`]);
    expect(s.reach.begun).toBe(true);
  });

  it("uses one authenticated copy for websites, payments, channels, calls and apps", async () => {
    const { s, calls } = await world({ networkUrl: SHARED, networkToken: "ses_ana", networkAccount: { id: "acc_1", name: "Ana" } });
    const r = new Router();
    loginRoutes(r, () => s);
    walletRoutes(r, () => s);
    connectionRoutes(r, () => s);
    expect((await ask(r, "GET", "/api/logins")).json.cloud).toBe(true);
    expect((await s.phone.status()).channels.map(c => c.channel)).toEqual(expect.arrayContaining(["call", "email"]));
    await s.reach.call("POST", "/connections", { slug: "linear" });
    expect((await ask(r, "GET", "/api/logins")).json.logins).toEqual([{ site: "shop.example" }]);
    expect((await ask(r, "GET", "/api/wallet")).json.shared).toBe(true);
    await ask(r, "DELETE", "/api/logins/shop.example");
    await s.phone.callLog.refresh();
    expect((await ask(r, "GET", "/api/connections")).json).toMatchObject({ cloud: true, own: false });
    await s.phone.status();
    expect(calls.map(c => new URL(c.url).pathname)).toContain("/logins/shop.example");
    expect(calls.every(c => c.session === "ses_ana" && c.bearer === s.keys.copyKey)).toBe(true);
  });

  it("reads the orb's status and Apps from the same account across Gmail removal and replacement", async () => {
    const { s } = await world({ cloudUrl: OWN, cloudToken: "fixture" });
    const r = new Router();
    connectionRoutes(r, () => s);
    loginRoutes(r, () => s);
    const site = "mail.google.com";
    let version = "first";
    const delayed = Promise.withResolvers<{ logins: { site: string; at: string }[] }>();
    const started = Promise.withResolvers<void>();
    let delay = false;
    vi.spyOn(s.cloud, "call").mockImplementation(async (method, path) => {
      if (path === "/connections") return { connections: [] };
      if (method === "DELETE" && path === "/logins/" + site) version = "";
      else if (path !== "/logins") throw new Error("unexpected route");
      if (delay) { delay = false; started.resolve(); return delayed.promise; }
      return { logins: version ? [{ site, at: version, domains: ["google.com"] }] : [] };
    });
    const status = async () => (await ask(r, "GET", "/api/apps/status?name=Gmail")).json;
    try {
      expect((await ask(r, "GET", "/api/logins")).json.logins[0].at).toBe("first");
      expect((await status()).facts).toContain("Sign-in version: first");
      delay = true;
      const old = status();
      await started.promise;
      expect((await ask(r, "DELETE", "/api/logins/" + site)).json.logins).toEqual([]);
      expect((await status()).facts).toContain("No current connection in Apps for Gmail");
      version = "second";
      expect((await ask(r, "GET", "/api/logins")).json.logins[0].at).toBe("second");
      expect((await status()).facts).toContain("Sign-in version: second");
      delayed.resolve({ logins: [{ site, at: "first" }] });
      expect((await old).facts).toContain("Sign-in version: second");
    } finally { await s.stop(); await s.egg.close(); }
  });

  it("keeps the wallet and browser closed when signed out", async () => {
    const { s, calls } = await world({ networkUrl: SHARED });
    const r = new Router();
    loginRoutes(r, () => s);
    walletRoutes(r, () => s);
    expect((await ask(r, "POST", "/api/logins/browser", { site: "shop.example" })).status).toBe(409);
    expect((await ask(r, "POST", "/api/wallet", {})).status).toBe(409);
    expect(calls).toHaveLength(0);
  });

  it("restores a returning account's copy without lending it to another sign-in", () => {
    const ana = { id: "a_1", name: "Ana" }, ben = { id: "a_2", name: "Ben" };
    const first = { copyKey: "first", copyBegun: true, networkAccount: ana };
    const out = switchCopy(first);
    expect(out.copyKey).toBeUndefined();
    const second = { ...out, ...switchCopy(out, ben.id), networkAccount: ben };
    expect(second.copyKey).toBeUndefined();
    const back = switchCopy({ ...second, copyKey: "second" }, ana.id);
    expect(back).toMatchObject({ copyKey: "first", copyBegun: true });
    expect(back.savedCopies?.[ben.id]?.copyKey).toBe("second");
  });

  it("has nowhere when there is no shared worker either", async () => {
    const { s, calls } = await world({});
    expect(s.reach).toMatchObject({ connected: false, begun: false });
    expect(await s.phone.status()).toMatchObject({ cloud: false, channels: [] });
    expect(calls).toEqual([]);
  });
});

describe("with a cloud of one's own", () => {
  const copyKey = `egc_${"a1".repeat(32)}`;

  it("keeps chat apps there, never on the shared worker", async () => {
    const { s, calls } = await world({ networkUrl: SHARED, cloudUrl: `${OWN}/`, cloudToken: "t" });
    expect(s.reach).toMatchObject({ own: true, connected: true, begun: true });
    const phone = await s.phone.status();
    expect(phone.own).toBe(true);
    expect(phone.channels.map((c) => c.hook)).toEqual([`${OWN}/channel/telegram`, `${OWN}/channel/email`]);
    expect(calls.map((c) => `${c.url} ${c.bearer}`)).toEqual([`${OWN}/channels t`]);
    expect(s.keys.copyKey).toBeUndefined();
    expect(s.reach.socket()).toEqual({ url: "wss://cloud.test/nudge", token: "t" });
  });

  it("wipes what this copy kept on the shared worker, once", async () => {
    const { s, calls } = await world({ networkUrl: SHARED, cloudUrl: OWN, cloudToken: "t", copyKey, copyBegun: true });
    await s.reach.leave();
    expect(calls.map((c) => `${c.method} ${c.url} ${c.bearer}`)).toEqual([`DELETE ${SHARED}/copy ${copyKey}`]);
    expect(s.keys.copyKey).toBeUndefined();
    expect(s.keys.copyBegun).toBeUndefined();
    await s.reach.leave();
    expect(calls).toHaveLength(1);
  });

  it("asks the shared worker nothing when nothing was kept there", async () => {
    const { s, calls } = await world({ networkUrl: SHARED, cloudUrl: OWN, cloudToken: "t", copyKey });
    await s.reach.leave();
    expect(calls).toEqual([]);
    expect(s.keys.copyKey).toBeUndefined();
  });

  it("leaves the shared copy alone while there is no cloud of one's own", async () => {
    const { s, calls } = await world({ networkUrl: SHARED, copyKey, copyBegun: true });
    await s.reach.leave();
    expect(calls).toEqual([]);
    expect(s.keys.copyKey).toBe(copyKey);
  });
});
