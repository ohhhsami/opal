// Chat apps and apps with no cloud of one's own (plan/50-shared-reach.md): they go to the shared worker, behind a
// key this copy made, and nothing is asked of it before something is kept there. The worker is a stand-in.
import { copyId, COPY_KEY } from "@egg/schema";
import { describe, expect, it } from "vitest";
import type { Keys } from "../src/config.ts";
import { FakeDriver } from "../src/runs/fake.ts";
import { Services } from "../src/services.ts";
import { newEgg } from "./fixture.ts";

const base = { egg: "Test", agent: "fake" as const, ears: "live" as const, models: { voice: "", drawer: "", thinker: null, helper: null, judge: "", hear: "" }, sandbox: false };
const SHARED = "https://shared.test", OWN = "https://cloud.test";

async function world(keys: Keys) {
  const egg = await newEgg();
  const calls: { method: string; url: string; bearer: string; body: any }[] = [];
  const fetcher = (async (url: string, init: RequestInit) => {
    const path = new URL(url).pathname;
    calls.push({ method: init.method ?? "GET", url, bearer: String((init.headers as Record<string, string>)?.authorization ?? "").replace("Bearer ", ""), body: init.body ? JSON.parse(String(init.body)) : null });
    const body = path === "/channels" ? { channels: [{ channel: "telegram", bot: "@opal_bot", paired: false, code: "1234", codeExpiresAt: null, link: null }, { channel: "email", bot: null, paired: false, code: null, codeExpiresAt: null, link: null }], main: null }
      : path === "/people" ? { owner: "", contacts: [], waiting: [], recent: [], sentToday: 0 } : path === "/sources" ? { sources: [{ source: "composio", connected: true, shown: "ak_…", deliveries: 0, triggers: [] }] } : { ok: true, receipts: [] };
    return new Response(JSON.stringify(body), { headers: { "content-type": "application/json" } });
  }) as unknown as typeof fetch;
  const s = new Services(egg, { driver: new FakeDriver([{ say: "ok" }]), settings: base, keys, fetcher });
  return { s, calls };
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
    expect(await s.sources.status()).toEqual({ cloud: true, own: false, sources: [{ source: "composio", connected: false, shown: null, deliveries: 0, triggers: [] }] });
    await expect(s.sources.signedIn("composio")).rejects.toThrow("Add the key first");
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

  it("keeps the apps' key there too", async () => {
    const { s, calls } = await world({ networkUrl: SHARED });
    expect((await s.sources.connect("composio", { key: "ak_test" })).sources[0]).toMatchObject({ connected: true });
    expect(calls.map((c) => `${c.method} ${c.url}`)).toEqual([`PUT ${SHARED}/sources/composio`, `GET ${SHARED}/sources`]);
    expect(calls[0]!.bearer).toBe(s.keys.copyKey);
  });

  it("has nowhere when there is no shared worker either", async () => {
    const { s, calls } = await world({});
    expect(s.reach).toMatchObject({ connected: false, begun: false });
    expect(await s.phone.status()).toMatchObject({ cloud: false, channels: [] });
    expect(await s.sources.status()).toEqual({ cloud: false, own: false, sources: [] });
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
