// A copy with no cloud of its own on the shared worker: plan/50-shared-reach.md.
import { describe, expect, it } from "vitest";
import { CHANNEL_TAKE_MS, COPY_ID, copyId, type Nudge } from "@egg/schema";
import { connectOpen } from "../src/connections/router.ts";
import { copyAddress, linkCopy, mailCopy } from "../src/shared-domain.ts";
import { loginsAsked } from "../src/logins/router.ts";
import { walletAsked } from "../src/wallet/router.ts";
import { admitCopy, computerRoute, copyAsked, copyHub, copyMay, copyOf, copyPath, isCopyHub, OWN_HUB, type Place } from "../src/copy.ts";
import { Phone } from "../src/channels/phone.ts";
import { telegram } from "../src/channels/telegram.ts";
import { matchRoute } from "../src/routes.ts";
import { migrateChannels } from "../src/store/channels.ts";
import { memoryDb } from "./db.ts";
import { helperObject, whose } from "../src/whose.ts";
import { countComputer, dropComputer, migrateComputers } from "../src/network/computers.ts";

const KEY = `egc_${"ab".repeat(32)}`;
const OTHER = `egc_${"cd".repeat(32)}`;
const route = (method: string, path: string) => matchRoute(method, path)!;

describe("a copy's key and address", () => {
  it("gives each key its own id, and its own hub", async () => {
    const [a, b] = [await copyId(KEY), await copyId(OTHER)];
    expect(a).toMatch(COPY_ID);
    expect(a).not.toBe(b);
    expect(await copyId(KEY)).toBe(a);
    expect(await copyOf(`Bearer ${KEY}`)).toBe(a);
    expect(copyHub(a)).not.toBe(OWN_HUB);
    expect(isCopyHub(copyHub(a))).toBe(true);
    expect(isCopyHub(OWN_HUB)).toBe(false);
    expect(isCopyHub(undefined)).toBeNull();
  });

  it("takes anything else for the owner's token", async () => {
    for (const header of [null, "", "Bearer a-cloud-token", `Bearer ${KEY}0`, `Bearer egc_${"AB".repeat(32)}`, KEY]) expect(await copyOf(header)).toBeNull();
  });

  it("reads the copy off the front of an address", async () => {
    const id = await copyId(KEY);
    expect(copyPath(`/c/${id}/channel/telegram`)).toEqual({ copy: id, pathname: "/channel/telegram" });
    expect(copyPath("/channel/telegram")).toEqual({ copy: null, pathname: "/channel/telegram" });
    expect(copyPath("/c/not-an-id/channel/telegram").copy).toBeNull();
    expect(copyPath(`/c/${id}`).copy).toBeNull();
  });
});

describe("what a copy may ask", () => {
  it("opens chat apps and apps, and nothing of a cloud of one's own", () => {
    for (const [method, path] of [["GET", "/channels"], ["PUT", "/channels/telegram"], ["POST", "/channels/telegram/pair"], ["POST", "/channels/telegram/say"], ["GET", "/nudge"],
      ["GET", "/people"], ["POST", "/actions/tracker.list_issues"], ["POST", "/channel/telegram"], ["DELETE", "/copy"],
      ["GET", "/catalog"], ["GET", "/connections"], ["POST", "/connections"], ["PUT", "/connections/notion"], ["DELETE", "/connections/notion"], ["GET", "/connect/back"], ["GET", "/connect/client.json"]] as const) {
      expect(copyMay(route(method, path)), path).toBe(true);
    }
    for (const [method, path] of [["GET", "/h/h_first/state"], ["POST", "/h/h_first/run"], ["POST", "/hook/h_first/w_1/abc"], ["GET", "/vault"], ["PUT", "/keys"], ["GET", "/wallet"], ["POST", "/wallet"],
      ["GET", "/logins"], ["GET", "/calls"], ["POST", "/calls"], ["PUT", "/channels/email"], ["PUT", "/channels/call"], ["POST", "/channel/call"], ["GET", "/channel/telegram/voice/n_1.mp3"]] as const) {
      expect(copyMay(route(method, path)), path).toBe(false);
    }
  });

  it("serves a copy's key from its own hub only", async () => {
    const [me, them] = [await copyId(KEY), await copyId(OTHER)];
    const channels = route("GET", "/channels");
    expect(copyAsked(channels, me, null)).toEqual({ copy: me });
    expect(copyAsked(channels, me, me)).toEqual({ copy: me });
    expect(copyAsked(channels, me, them)).toEqual({ refuse: 401 });
    expect(copyAsked(route("GET", "/wallet"), me, null)).toMatchObject({ refuse: 403 });
    expect(copyAsked(route("POST", "/h/h_first/run"), me, null)).toEqual({ refuse: 403, why: "Sign in to Opal first" });
  });

  it("opens a copy's helpers' computers and keys behind an account's session only", async () => {
    const me = await copyId(KEY);
    for (const [method, path] of [["POST", "/h/h_first/provision"], ["POST", "/h/h_prices/park"], ["GET", "/h/h_first/state"], ["GET", "/h/h_first/screen"], ["PUT", "/keys"], ["GET", "/keys"]] as const) {
      expect(computerRoute(route(method, path)), path).toBe(true);
      expect(copyAsked(route(method, path), me, null, true), path).toEqual({ copy: me });
      expect(copyAsked(route(method, path), me, me, true), path).toMatchObject({ refuse: 403 });
    }
    for (const [method, path] of [
      ["GET", "/computers"], ["GET", "/wallet"], ["POST", "/wallet"], ["PUT", "/wallet/card_a"], ["DELETE", "/wallet/card_a"],
      ["GET", "/apps/access"], ["GET", "/logins"], ["PUT", "/logins/site.example"], ["DELETE", "/logins/site.example"],
      ["GET", "/vault"], ["PUT", "/vault/key"], ["DELETE", "/vault/key"], ["GET", "/calls"], ["POST", "/calls"],
      ["PUT", "/channels/call"], ["POST", "/channels/email/pair"], ["GET", "/links/lk_x/tunnel"], ["GET", "/hooks/h_first/w_1"],
    ] as const) {
      const asked = route(method, path);
      expect(copyAsked(asked, me, null), path).toMatchObject({ refuse: 403 });
      expect(copyAsked(asked, me, null, true), path).toEqual({ copy: me });
      expect(copyAsked(asked, me, me, true), path).toMatchObject({ refuse: 403 });
    }
    expect(copyAsked(route("POST", "/hook/h_first/w_1/abc"), me, null, true)).toMatchObject({ refuse: 403 });
  });

  it("binds a copy to one account, including its previously anonymous routes", () => {
    const sql = memoryDb();
    migrateChannels(sql);
    expect(admitCopy(sql, null)).toBe(true);
    expect(admitCopy(sql, "a_1")).toBe(true);
    expect(admitCopy(sql, "a_2")).toBe(false);
    expect(admitCopy(sql, null)).toBe(false);
    expect(admitCopy(sql, "a_1")).toBe(true);
  });

  it("serves website sessions and cards from the selected hub", async () => {
    for (const name of ["one", "two"]) {
      const here = { hub: { appAccess: () => ({ connections: [name], logins: [name] }), logins: () => ({ logins: [name] }), wallet: () => ({ cards: [name] }) } } as unknown as Place;
      const req = new Request("https://shared.test");
      expect(await (await loginsAsked(route("GET", "/apps/access"), req, here))!.json()).toEqual({ connections: [name], logins: [name] });
      expect(await (await loginsAsked(route("GET", "/logins"), req, here))!.json()).toEqual({ logins: [name] });
      expect(await (await walletAsked(route("GET", "/wallet"), req, here))!.json()).toEqual({ cards: [name] });
    }
  });

  it("dedicates an email address and a separate browser origin to each copy", async () => {
    const id = await copyId(KEY), domain = "private.test";
    expect(mailCopy(domain, copyAddress(domain, id))).toBe(id);
    expect(mailCopy(domain, copyAddress("elsewhere.test", id))).toBeNull();
    expect(mailCopy(null, copyAddress(domain, id))).toBeNull();
    expect(linkCopy(domain, id + "." + domain)).toBe(id);
    expect(linkCopy(domain, id + "." + domain + ".invalid")).toBeNull();
    expect(linkCopy(domain, "egg." + domain)).toBeNull();
  });

  it("keeps each copy's helpers apart from the owner's and each other's", async () => {
    const me = await copyId(KEY);
    expect(helperObject(null, "h_first")).toBe("h_first");
    expect(helperObject(me, "h_first")).toBe(`${me}-h_first`);
    expect(whose(helperObject(me, "h_first"))).toEqual({ copy: me, helper: "h_first" });
    expect(whose("h_first")).toEqual({ copy: null, helper: "h_first" });
    expect(helperObject(me, "h_first")).not.toBe(helperObject(await copyId(OTHER), "h_first"));
  });

  it("keeps the owner's token to plain addresses", async () => {
    expect(copyAsked(route("GET", "/channels"), null, null)).toEqual({ copy: null });
    expect(copyAsked(route("GET", "/wallet"), null, null)).toEqual({ copy: null });
    expect(copyAsked(route("GET", "/channels"), null, await copyId(KEY))).toEqual({ refuse: 404 });
  });

  it("gives a copy its own sign-in return for apps from Opal's catalog", async () => {
    const id = await copyId(KEY);
    const origin = `https://egg.example.workers.dev/c/${id}`;
    const there = { hub: null, origin, copy: id } as unknown as Place;
    const doc = await (await connectOpen(route("GET", "/connect/client.json"), new URL(`${origin}/connect/client.json`), there))!.json();
    expect(doc).toMatchObject({ client_id: `${origin}/connect/client.json`, redirect_uris: [`${origin}/connect/back`] });
  });

  it("has no provider sign-in or event delivery routes", () => {
    for (const [method, path] of [["GET", "/sources"], ["PUT", "/sources/composio"], ["POST", "/source/composio"],
      ["GET", "/source/composio/back/gmail/sig"], ["POST", "/sources/composio/apps/gmail/link"]] as const) {
      expect(matchRoute(method, path)).toBeNull();
    }
  });
});

const TOKEN = "123456789:AAExampleExampleExampleExampleExample";
const text = (update_id: number, words: string) => ({ update_id, message: { message_id: update_id, chat: { id: 7, type: "private" }, text: words } });

/** A copy's hub: no cloud half behind it. */
async function world(listeners: number) {
  const sql = memoryDb();
  migrateChannels(sql);
  const sent: { method: string; body: any }[] = [];
  const fetcher = (async (url: string, init: RequestInit) => {
    const method = url.slice(url.lastIndexOf("/") + 1);
    sent.push({ method, body: JSON.parse(String(init.body)) });
    return Response.json({ ok: true, result: method === "getMe" ? { id: 42, username: "egg_test_bot" } : true });
  }) as unknown as typeof fetch;
  const adapter = telegram(fetcher);
  const state = { now: new Date("2026-12-06T10:00:00Z"), listeners };
  const nudges: Nudge[] = [], alarms: number[] = [], chats: string[] = [];
  const phone = new Phone({
    sql, adapter: () => adapter, now: () => state.now,
    seal: async (name, value) => ({ iv: name, ct: value }),
    open: async (name, sealed) => (sealed.iv === name ? sealed.ct : null),
    listeners: () => state.listeners,
    nudge: (n) => void nudges.push(n),
    wakeAt: async (ms) => void alarms.push(ms),
    half: () => false,
    chat: async (_h, _c, words) => { chats.push(words); return { ok: true }; },
    decide: async () => ({ ok: false, reason: "No cloud computer" }),
  });
  const origin = `https://egg.example.workers.dev/c/${await copyId(KEY)}`;
  await phone.connect("telegram", { token: TOKEN }, origin);
  const hookUrl = sent.find((s) => s.method === "setWebhook")!.body.url as string;
  const secret = sent.find((s) => s.method === "setWebhook")!.body.secret_token as string;
  const hook = (update: unknown) => phone.hook("telegram", { url: hookUrl, headers: { "x-telegram-bot-api-secret-token": secret }, body: JSON.stringify(update) });
  await hook(text(1, phone.pair("telegram")!.code!));
  sent.length = 0; alarms.length = 0;
  const says = () => sent.filter((s) => s.method === "sendMessage").map((s) => s.body.text as string);
  const waiting = () => sql.exec<{ id: string; state: string }>("SELECT id,state FROM chat_pending ORDER BY rowid");
  return { phone, hook, hookUrl, origin, says, waiting, state, nudges, alarms, chats };
}

describe("a copy's messages", () => {
  it("points the platform at the copy's own address", async () => {
    const w = await world(1);
    expect(w.hookUrl).toBe(`${w.origin}/channel/telegram`);
  });

  it("go to the Mac that is listening, and never to a cloud half when it is slow", async () => {
    const w = await world(1);
    await w.hook(text(2, "hello"));
    expect(w.nudges).toEqual([{ type: "chat", channel: "telegram", id: w.waiting()[0]!.id }]);
    w.state.now = new Date(w.state.now.getTime() + CHANNEL_TAKE_MS + 60_000);
    await w.phone.due();
    expect(w.chats).toEqual([]);
    expect(w.alarms).toEqual([]);
    expect(w.waiting()).toEqual([{ id: w.waiting()[0]!.id, state: "waiting" }]);
    expect(w.phone.take(w.waiting()[0]!.id, "11111111-1111-4111-8111-111111111111")).toEqual({ ok: true, text: "hello" });
  });

  it("wait for a Mac that is asleep, and say so once", async () => {
    const w = await world(0);
    await w.hook(text(2, "hello"));
    await w.hook(text(3, "are you there"));
    expect(w.chats).toEqual([]);
    expect(w.alarms).toEqual([]);
    expect(w.says()).toEqual(["My Mac is asleep. I will answer when it wakes."]);
    expect(w.waiting().map((p) => p.state)).toEqual(["waiting", "waiting"]);
    await w.phone.due();
    expect(w.chats).toEqual([]);
  });
});

describe("computers on the shared worker", () => {
  it("gives an account so many, counts each helper once, and frees a removed one", () => {
    const sql = memoryDb();
    migrateComputers(sql);
    const now = new Date("2026-12-09T10:00:00Z");
    expect(countComputer(sql, "a_1", "c-h_1", 2, now)).toBe(true);
    expect(countComputer(sql, "a_1", "c-h_1", 2, now)).toBe(true);
    expect(countComputer(sql, "a_1", "c-h_2", 2, now)).toBe(true);
    expect(countComputer(sql, "a_1", "c-h_3", 2, now)).toBe(false);
    expect(countComputer(sql, "a_2", "d-h_3", 2, now)).toBe(true);
    dropComputer(sql, "a_1", "c-h_1");
    expect(countComputer(sql, "a_1", "c-h_3", 2, now)).toBe(true);
  });
});
