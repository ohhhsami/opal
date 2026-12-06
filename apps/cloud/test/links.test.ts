// Private links: one address, one browser, five minutes, and nothing behind it once it is done. plan/52-private-links.md.
import { describe, expect, it } from "vitest";
import { frame, FRAME, LINK_COOKIE, LINK_MS, TUNNEL_BODY, unframe, type Nudge, type TunnelDown } from "@egg/schema";
import { deepOf, Links } from "../src/links/links.ts";
import { Tunnel } from "../src/links/relay.ts";
import { allLinks, migrateLinks, type LinkCard } from "../src/store/links.ts";
import { memoryDb } from "./db.ts";
import { pair, type End } from "./wire.ts";

const ORIGIN = "https://opal.example.workers.dev";
const CARD: LinkCard = { channel: "telegram", hatchling: "h_prices", approval: "ap_1", press: null };
const tick = (ms = 0) => new Promise((ok) => setTimeout(ok, ms));
const down = (end: End): TunnelDown[] => end.heard.filter((d): d is string => typeof d === "string").map((d) => JSON.parse(d) as TunnelDown);

function world(options: { own?: boolean; origin?: string | null; listeners?: number; mac?: boolean } = {}) {
  const sql = memoryDb();
  migrateLinks(sql);
  const state = { now: Date.parse("2026-12-06T10:00:00Z"), listeners: options.listeners ?? 1 };
  const nudges: Nudge[] = [];
  const done: LinkCard[] = [];
  /** The far end of every socket the worker accepted: a browser's, or the Mac's. */
  const far: End[] = [];
  /** The worker's end of the socket to the helper's screen. */
  const screens: End[] = [];
  const links: Links = new Links({
    sql,
    own: () => options.own ?? true,
    origin: () => (options.origin === undefined ? ORIGIN : options.origin),
    listeners: () => state.listeners,
    nudge: (n) => {
      nudges.push(n);
      // The Mac hears the nudge and opens its tunnel.
      if (n.type === "link" && options.mac !== false) links.tunnel(new Request(`${ORIGIN}/links/${n.id}/tunnel`, { headers: { upgrade: "websocket" } }));
    },
    wakeAt: () => undefined,
    name: async () => "Pip",
    screen: async () => { const [worker, machine] = pair(); screens.push(machine); return worker; },
    upgrade: () => { const [server, client] = pair(); far.push(client); return { server, response: new Response(null, { status: 200, headers: { "x-test": "upgraded" } }) }; },
    done: async (card) => void done.push(card),
    now: () => state.now,
    waitMs: 20,
  });
  const ask = (path: string, init: { method?: string; cookie?: string; socket?: boolean; headers?: Record<string, string>; body?: string } = {}) =>
    links.fetch(new Request(`${ORIGIN}${path}`, {
      method: init.method ?? "GET",
      headers: { ...(init.cookie ? { cookie: `${LINK_COOKIE}=${init.cookie}` } : {}), ...(init.socket ? { upgrade: "websocket" } : {}), ...init.headers },
      ...(init.body === undefined ? {} : { body: init.body }),
    }));
  /** Opens the link as the first browser does, and gives back what that browser now holds. */
  const open = async (url: string) => {
    const path = new URL(url).pathname;
    const opened = await ask(path, { method: "POST" });
    const session = new RegExp(`${LINK_COOKIE}=([\\w-]+)`).exec(opened.headers.get("set-cookie") ?? "")?.[1] ?? "";
    return { opened, session, path };
  };
  return { links, sql, state, nudges, done, far, screens, ask, open };
}

describe("a private link", () => {
  it("is only hosted by the owner's own cloud, once its address is known", async () => {
    expect(await world({ own: false }).links.make({ kind: "screen", hatchling: "h_prices", card: null })).toEqual({ ok: false, reason: "off" });
    const w = world({ origin: null });
    expect(w.links.on()).toBe(false);
    expect(await w.links.make({ kind: "opal", deep: "/" })).toEqual({ ok: false, reason: "off" });
    expect(world().links.on()).toBe(true);
  });

  it("opens with a press, for one browser, and keeps only hashes", async () => {
    const w = world();
    const made = await w.links.make({ kind: "screen", hatchling: "h_prices", card: CARD });
    if (!made.ok) throw new Error("not made");
    expect(made.url).toMatch(new RegExp(`^${ORIGIN}/l/[\\w-]{40,}$`));
    const token = made.url.slice(made.url.lastIndexOf("/") + 1);
    const row = allLinks(w.sql)[0]!;
    expect(row.token).not.toContain(token);
    expect(row.token).toMatch(/^[0-9a-f]{64}$/);
    // Looking at the address opens nothing: a chat app's preview does only this.
    const door = await w.ask(`/l/${token}`);
    expect(door.status).toBe(200);
    expect(door.headers.get("set-cookie")).toBeNull();
    expect(door.headers.get("cache-control")).toBe("no-store");
    expect(await door.text()).toContain("Pip&#39;s screen");
    const { opened, session } = await w.open(made.url);
    expect(opened.status).toBe(303);
    expect(opened.headers.get("location")).toBe("/l/");
    expect(opened.headers.get("set-cookie")).toMatch(/Secure; HttpOnly; SameSite=Lax; Max-Age=300$/);
    expect(allLinks(w.sql)[0]!.session).not.toBe(session);
    expect(await w.links.kind(session)).toBe("screen");
    // Another browser with the same address gets nothing; the first comes back in.
    expect((await w.ask(`/l/${token}`)).status).toBe(404);
    expect((await w.ask(`/l/${token}`, { method: "POST" })).status).toBe(404);
    expect((await w.ask(`/l/${token}`, { cookie: session })).status).toBe(303);
    const page = await w.ask("/l/", { cookie: session });
    expect(page.status).toBe(200);
    expect(await page.text()).toContain("/_egg/link.js");
    expect(await (await w.ask("/l/state", { cookie: session })).json()).toEqual({ kind: "screen", name: "Pip's screen", until: new Date(w.state.now + LINK_MS).toISOString() });
    // A screen link never reaches Opal on the Mac.
    expect((await w.ask("/api/state", { cookie: session })).status).toBe(404);
  });

  it("is destroyed by Done, and the card it came from is answered", async () => {
    const w = world();
    const made = await w.links.make({ kind: "screen", hatchling: "h_prices", card: CARD });
    if (!made.ok) throw new Error("not made");
    const { session, path } = await w.open(made.url);
    const socket = await w.ask("/l/screen", { cookie: session, socket: true });
    expect(socket.headers.get("x-test")).toBe("upgraded");
    const [browser, machine] = [w.far[0]!, w.screens[0]!];
    browser.send("key");
    machine.send("pixels");
    expect(machine.heard).toEqual(["key"]);
    expect(browser.heard).toEqual(["pixels"]);
    const done = await w.ask("/l/done", { cookie: session, method: "POST" });
    expect(done.status).toBe(200);
    expect(done.headers.get("set-cookie")).toContain("Max-Age=0");
    expect(w.done).toEqual([CARD]);
    expect(allLinks(w.sql)).toEqual([]);
    expect(browser.closed && machine.closed).toBe(true);
    expect(await w.links.kind(session)).toBeNull();
    expect((await w.ask("/l/state", { cookie: session })).status).toBe(404);
    expect((await w.ask("/l/", { cookie: session })).status).toBe(404);
    expect((await w.ask(path, { method: "POST" })).status).toBe(404);
    expect((await w.ask("/l/screen", { cookie: session, socket: true })).status).toBe(404);
  });

  it("ends by itself after five minutes", async () => {
    const w = world();
    const made = await w.links.make({ kind: "screen", hatchling: "h_prices", card: CARD });
    if (!made.ok) throw new Error("not made");
    const { session } = await w.open(made.url);
    await w.ask("/l/screen", { cookie: session, socket: true });
    w.state.now += LINK_MS - 1;
    expect(w.links.due()).toBe(w.state.now + 1);
    expect((await w.ask("/l/state", { cookie: session })).status).toBe(200);
    w.state.now += 1;
    expect((await w.ask("/l/state", { cookie: session })).status).toBe(404);
    expect(w.links.due()).toBeNull();
    expect(allLinks(w.sql)).toEqual([]);
    expect(w.far[0]!.closed).toBe(true);
    // Its time ran out: the card was not answered for the owner.
    expect(w.done).toEqual([]);
  });

  it("is one at a time: a new one ends the one before", async () => {
    const w = world();
    const first = await w.links.make({ kind: "screen", hatchling: "h_prices", card: null });
    if (!first.ok) throw new Error("not made");
    const { session } = await w.open(first.url);
    const second = await w.links.make({ kind: "screen", hatchling: "h_other", card: null });
    expect(second.ok).toBe(true);
    expect(allLinks(w.sql)).toHaveLength(1);
    expect(await w.links.kind(session)).toBeNull();
    expect((await w.ask(new URL(first.url).pathname)).status).toBe(404);
  });

  it("opens only on a path of Opal's own", () => {
    expect(deepOf("/?waiting=pr_1")).toBe("/?waiting=pr_1");
    expect(deepOf("//evil.example")).toBe("/");
    expect(deepOf("https://evil.example")).toBe("/");
    expect(deepOf("/l/state")).toBe("/");
    expect(deepOf("/\\evil.example")).toBe("/");
  });
});

describe("a link to Opal on the Mac", () => {
  it("is not made while the Mac is asleep, or does not answer", async () => {
    const asleep = world({ listeners: 0 });
    expect(await asleep.links.make({ kind: "opal", deep: "/" })).toEqual({ ok: false, reason: "asleep" });
    expect(asleep.nudges).toEqual([]);
    const silent = world({ mac: false });
    expect(await silent.links.make({ kind: "opal", deep: "/" })).toEqual({ ok: false, reason: "asleep" });
    expect(silent.nudges).toHaveLength(1);
    expect(allLinks(silent.sql)).toEqual([]);
  });

  it("passes the one browser's requests down the tunnel, and the Mac's answers back", async () => {
    const w = world();
    const made = await w.links.make({ kind: "opal", deep: "/?waiting=pr_1" });
    if (!made.ok) throw new Error("not made");
    expect(w.nudges).toEqual([{ type: "link", id: allLinks(w.sql)[0]!.id, until: w.state.now + LINK_MS }]);
    const mac = w.far[0]!;
    // Without the key nothing goes down.
    expect((await w.ask("/api/state")).status).toBe(404);
    const { opened, session } = await w.open(made.url);
    expect(opened.headers.get("location")).toBe("/?waiting=pr_1");
    expect(await w.links.kind(session)).toBe("opal");
    const answer = w.ask("/api/state?x=1", { cookie: session, method: "POST", body: "{\"a\":1}", headers: { "content-type": "application/json", authorization: "Bearer nope" } });
    await tick();
    const [req, end] = down(mac);
    expect(req).toEqual({ t: "req", n: 1, method: "POST", path: "/api/state?x=1", headers: [["content-type", "application/json"]] });
    expect(end).toEqual({ t: "end", n: 1 });
    const body = mac.heard.find((d) => typeof d !== "string") as ArrayBuffer;
    expect(new TextDecoder().decode(unframe(body)!.payload)).toBe("{\"a\":1}");
    mac.send(JSON.stringify({ t: "res", n: 1, status: 201, headers: [["content-type", "text/plain"], ["set-cookie", "x=1"], ["cache-control", "public"]] }));
    mac.send(frame(1, FRAME.body, new TextEncoder().encode("hello ")));
    mac.send(frame(1, FRAME.body, new TextEncoder().encode("owner")));
    mac.send(JSON.stringify({ t: "end", n: 1 }));
    const got = await answer;
    expect(got.status).toBe(201);
    expect(got.headers.get("content-type")).toBe("text/plain");
    expect(got.headers.get("set-cookie")).toBeNull();
    expect(got.headers.get("cache-control")).toBe("no-store");
    expect(await got.text()).toBe("hello owner");
  });

  it("never passes keys, the wallet, logins or a terminal, and carries only a helper's screen as a socket", async () => {
    const w = world();
    const made = await w.links.make({ kind: "opal", deep: "/" });
    if (!made.ok) throw new Error("not made");
    const { session } = await w.open(made.url);
    const mac = w.far[0]!;
    for (const path of ["/api/wallet", "/api/logins/x", "/api/keys", "/api/settings", "/api/setup/cloud", "/api/cloud/h_a/shell", "/api/terminal"]) {
      expect((await w.ask(path, { cookie: session })).status, path).toBe(403);
    }
    expect((await w.ask("/api/terminal", { cookie: session, socket: true })).status).toBe(403);
    expect((await w.ask("/api/events", { cookie: session, socket: true })).status).toBe(403);
    expect(mac.heard).toEqual([]);
    const joined = await w.ask("/api/cloud/h_a/screen", { cookie: session, socket: true, headers: { "sec-websocket-protocol": "binary" } });
    expect(joined.headers.get("x-test")).toBe("upgraded");
    expect(down(mac)).toEqual([{ t: "ws", n: 1, path: "/api/cloud/h_a/screen", protocols: ["binary"] }]);
    const browser = w.far[1]!;
    browser.send(new Uint8Array([1, 2, 3]));
    expect(unframe(mac.heard[1] as ArrayBuffer)).toEqual({ n: 1, kind: FRAME.binary, payload: new Uint8Array([1, 2, 3]) });
    mac.send(frame(1, FRAME.text, new TextEncoder().encode("hi")));
    expect(browser.heard).toEqual(["hi"]);
  });

  it("tells the Mac it is over, and answers nothing after", async () => {
    const w = world();
    const made = await w.links.make({ kind: "opal", deep: "/" });
    if (!made.ok) throw new Error("not made");
    const { session } = await w.open(made.url);
    const mac = w.far[0]!;
    const hanging = w.ask("/api/state", { cookie: session });
    await tick();
    expect((await w.ask("/l/done", { cookie: session, method: "POST" })).status).toBe(200);
    expect(down(mac).at(-1)).toEqual({ t: "over" });
    expect(mac.closed).toBe(true);
    expect((await hanging).status).toBe(502);
    expect((await w.ask("/api/state", { cookie: session })).status).toBe(404);
    expect(w.done).toEqual([]);
    // A tunnel for a link that is gone is refused.
    expect(w.links.tunnel(new Request(`${ORIGIN}/links/${w.nudges[0]!.type === "link" ? w.nudges[0]!.id : ""}/tunnel`, { headers: { upgrade: "websocket" } })).status).toBe(404);
  });

  it("says so when the Mac's tunnel drops", async () => {
    const w = world();
    const made = await w.links.make({ kind: "opal", deep: "/" });
    if (!made.ok) throw new Error("not made");
    const { session } = await w.open(made.url);
    w.far[0]!.close();
    expect((await w.ask("/api/state", { cookie: session })).status).toBe(503);
    // The link lives on: the Mac may come back.
    expect(await w.links.kind(session)).toBe("opal");
  });
});

describe("the tunnel", () => {
  it("turns a failure, a body too large and a closed wire into plain answers", async () => {
    const [worker, mac] = pair();
    let gone = 0;
    const tunnel = new Tunnel(worker, () => void gone++);
    const failed = tunnel.fetch(new Request("https://x/a"), "/a");
    await tick();
    mac.send(JSON.stringify({ t: "fail", n: 1 }));
    expect((await failed).status).toBe(502);
    expect((await tunnel.fetch(new Request("https://x/a", { headers: { "content-length": String(TUNNEL_BODY + 1) } }), "/a")).status).toBe(413);
    const empty = tunnel.fetch(new Request("https://x/b"), "/b");
    await tick();
    mac.send(JSON.stringify({ t: "res", n: 2, status: 204, headers: [] }));
    expect((await empty).status).toBe(204);
    mac.send("ping");
    mac.close();
    expect(gone).toBe(1);
    expect(tunnel.open).toBe(false);
    expect((await tunnel.fetch(new Request("https://x/c"), "/c")).status).toBe(503);
  });

  it("tells the Mac when the browser stops reading", async () => {
    const [worker, mac] = pair();
    const tunnel = new Tunnel(worker, () => undefined);
    const asked = tunnel.fetch(new Request("https://x/stream"), "/stream");
    await tick();
    mac.send(JSON.stringify({ t: "res", n: 1, status: 200, headers: [] }));
    const got = await asked;
    await got.body!.cancel();
    expect(down(mac).at(-1)).toEqual({ t: "abort", n: 1 });
  });
});
