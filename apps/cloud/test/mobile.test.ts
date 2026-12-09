// A Mac's room for its phones (plan/57-phone-app.md): the pinned host key, pairing by code hash, tickets and their
// epoch, passing sealed frames without reading them, and the sealed inbox.
import { describe, expect, it } from "vitest";
import { DatabaseSync } from "node:sqlite";
import { codeHash, hostText, idOf, INBOX_MAX, PAIR_MS, randomB64u, ticketText, type HostDown } from "@egg/schema/mobile";
import { newDeviceKey, newHostKey, signText } from "@egg/schema/mobile-seal";
import type { Sql } from "../src/store/sql.ts";
import { migrateMobile } from "../src/store/mobile.ts";
import { Room, type RoomSocket } from "../src/mobile/room.ts";
import { iceServers, STUN } from "../src/mobile/turn.ts";

type Fake = RoomSocket & { tags: string[]; sent: string[]; closed: number | null };

async function hostKey() {
  const { key, pub } = await newHostKey();
  return { key, pub, mac: await idOf(pub) };
}

async function world() {
  const db = new DatabaseSync(":memory:");
  const sql: Sql = { exec: (q, ...p) => db.prepare(q).all(...(p as never[])) as never[] };
  migrateMobile(sql);
  const clock = { now: 1_800_000_000_000 };
  const sockets: Fake[] = [];
  const room = new Room({
    sql,
    now: () => clock.now,
    accept: (tags) => {
      const socket: Fake = { tags, sent: [], closed: null, send(d) { if (this.closed !== null) throw new Error("closed"); this.sent.push(d); }, close(code = 1000) { this.closed = code; } };
      sockets.push(socket);
      return { socket, response: new Response(null, { status: 200 }) };
    },
    sockets: (tag) => sockets.filter((s) => s.closed === null && s.tags.includes(tag)),
    ice: async () => STUN,
  });
  const mac = await hostKey();
  const url = (path: string) => `https://cloud.test/m/${mac.mac}${path}`;
  const call = (method: string, path: string, body?: unknown, headers: Record<string, string> = {}) =>
    room.fetch(new Request(url(path), { method, headers: { "content-type": "application/json", ...headers }, body: body === undefined ? undefined : JSON.stringify(body) }));
  const host = (keyOf = mac, at = clock.now) => signText(keyOf.key, hostText(mac.mac, at)).then((sig) =>
    call("GET", "/host", undefined, { upgrade: "websocket", "x-opal-key": keyOf.pub, "x-opal-at": String(at), "x-opal-sig": sig }));
  const hostSocket = () => sockets.find((s) => s.closed === null && s.tags.includes("host"))!;
  const down = (): HostDown[] => hostSocket().sent.map((d) => JSON.parse(d) as HostDown);
  const up = (message: unknown) => room.heard(["host"], JSON.stringify(message));
  return { room, clock, sockets, mac, call, host, hostSocket, down, up };
}

/** A phone paired the whole way: code, number asked, the Mac admits it. */
async function paired(w: Awaited<ReturnType<typeof world>>) {
  await w.host();
  const code = randomB64u(16);
  await w.up({ t: "pair", hash: await codeHash(code), until: w.clock.now + PAIR_MS });
  const phone = await newDeviceKey();
  const asked = await w.call("POST", "/pair", { code, pub: phone.pub, name: "Theo's phone" });
  expect(asked.status).toBe(202);
  const { pair } = await asked.json() as { pair: string };
  const device = await idOf(phone.pub);
  await w.up({ t: "admit", pair, device });
  const ticket = async () => {
    w.clock.now += 1000;
    const at = w.clock.now;
    const res = await w.call("POST", "/ticket", { device, at, sig: await signText(phone.key, ticketText(w.mac.mac, device, at)) });
    return { res, ticket: res.ok ? (await res.json() as { ticket: string }).ticket : "" };
  };
  return { phone, device, pair, code, ticket };
}

describe("the Mac's socket", () => {
  it("pins the first host key whose id is the room's, and refuses another", async () => {
    const w = await world();
    expect((await w.host()).status).toBe(200);
    expect(w.down()[0]).toEqual({ t: "hello", devices: [] });
    const other = await hostKey();
    w.clock.now += 1000;
    expect((await w.host(other)).status).toBe(401);
  });

  it("refuses a stale time and a time used before", async () => {
    const w = await world();
    expect((await w.host(w.mac, w.clock.now - 120_000)).status).toBe(401);
    expect((await w.host()).status).toBe(200);
    expect((await w.host()).status).toBe(401);
  });

  it("a new socket replaces the old", async () => {
    const w = await world();
    await w.host();
    const first = w.hostSocket();
    w.clock.now += 1;
    await w.host();
    expect(first.closed).toBe(4000);
    expect(w.hostSocket()).not.toBe(first);
  });
});

describe("pairing", () => {
  it("passes the phone's key to the Mac and admits it only on the Mac's word", async () => {
    const w = await world();
    const p = await paired(w);
    expect(w.down().find((d) => d.t === "asked")).toMatchObject({ t: "asked", pair: p.pair, pub: p.phone.pub, name: "Theo's phone" });
    const state = await (await w.call("GET", `/pair/${p.pair}`)).json();
    expect(state).toEqual({ state: "admitted", device: p.device });
  });

  it("a code is used once, and not after its time", async () => {
    const w = await world();
    const p = await paired(w);
    const again = await newDeviceKey();
    expect((await w.call("POST", "/pair", { code: p.code, pub: again.pub })).status).toBe(404);
    const late = randomB64u(16);
    await w.up({ t: "pair", hash: await codeHash(late), until: w.clock.now + PAIR_MS });
    w.clock.now += PAIR_MS + 1;
    expect((await w.call("POST", "/pair", { code: late, pub: again.pub })).status).toBe(404);
  });

  it("the Mac cannot admit a key other than the one the phone gave", async () => {
    const w = await world();
    await w.host();
    const code = randomB64u(16);
    await w.up({ t: "pair", hash: await codeHash(code), until: w.clock.now + PAIR_MS });
    const phone = await newDeviceKey(), stranger = await newDeviceKey();
    const { pair } = await (await w.call("POST", "/pair", { code, pub: phone.pub })).json() as { pair: string };
    await w.up({ t: "admit", pair, device: await idOf(stranger.pub) });
    expect(await (await w.call("GET", `/pair/${pair}`)).json()).toEqual({ state: "waiting" });
    await w.up({ t: "refuse", pair });
    expect(await (await w.call("GET", `/pair/${pair}`)).json()).toEqual({ state: "refused" });
  });

  it("with the Mac asleep, a code is kept for later", async () => {
    const w = await world();
    await w.host();
    const code = randomB64u(16);
    await w.up({ t: "pair", hash: await codeHash(code), until: w.clock.now + PAIR_MS });
    w.hostSocket().close(1000);
    const phone = await newDeviceKey();
    expect((await w.call("POST", "/pair", { code, pub: phone.pub })).status).toBe(503);
  });

  it("refuses a key that is not a P-256 point", async () => {
    const w = await world();
    await w.host();
    expect((await w.call("POST", "/pair", { code: "x", pub: randomB64u(32) })).status).toBe(400);
  });
});

describe("tickets", () => {
  it("are signed for a known phone, and let it in", async () => {
    const w = await world();
    const p = await paired(w);
    const { res, ticket } = await p.ticket();
    expect(res.status).toBe(200);
    expect(ticket.split(".")).toHaveLength(3);
    const jwks = await (await w.call("GET", "/jwks")).json() as { keys: { kty: string; crv: string; d?: string }[] };
    expect(jwks.keys[0]).toMatchObject({ kty: "EC", crv: "P-256" });
    expect(jwks.keys[0]!.d).toBeUndefined();
    expect((await w.call("GET", `/phone?ticket=${ticket}`, undefined, { upgrade: "websocket" })).status).toBe(200);
    expect(w.down().at(-1)).toMatchObject({ t: "join", device: p.device });
  });

  it("refuse a signature from another key, and a time used before", async () => {
    const w = await world();
    const p = await paired(w);
    const other = await newDeviceKey();
    const at = w.clock.now + 1;
    expect((await w.call("POST", "/ticket", { device: p.device, at, sig: await signText(other.key, ticketText(w.mac.mac, p.device, at)) })).status).toBe(401);
    const sig = await signText(p.phone.key, ticketText(w.mac.mac, p.device, at));
    expect((await w.call("POST", "/ticket", { device: p.device, at, sig })).status).toBe(200);
    expect((await w.call("POST", "/ticket", { device: p.device, at, sig })).status).toBe(401);
  });

  it("end after five minutes", async () => {
    const w = await world();
    const p = await paired(w);
    const { ticket } = await p.ticket();
    w.clock.now += 301_000;
    expect((await w.call("POST", "/ice", undefined, { authorization: `Bearer ${ticket}` })).status).toBe(401);
  });

  it("forgetting a phone voids its tickets and closes its sockets", async () => {
    const w = await world();
    const p = await paired(w);
    const { ticket } = await p.ticket();
    await w.call("GET", `/phone?ticket=${ticket}`, undefined, { upgrade: "websocket" });
    const phoneSocket = w.sockets.find((s) => s.tags.includes("phone"))!;
    await w.up({ t: "forget", device: p.device });
    expect(phoneSocket.closed).toBe(4003);
    expect((await w.call("POST", "/ice", undefined, { authorization: `Bearer ${ticket}` })).status).toBe(401);
    expect((await p.ticket()).res.status).toBe(401);
  });

  it("a ticket for one Mac does not open another's room", async () => {
    const a = await world(), b = await world();
    const p = await paired(a);
    const { ticket } = await p.ticket();
    expect((await b.call("POST", "/ice", undefined, { authorization: `Bearer ${ticket}` })).status).toBe(401);
  });
});

describe("the relay", () => {
  it("passes frames both ways without reading them, and says when a phone leaves", async () => {
    const w = await world();
    const p = await paired(w);
    const { ticket } = await p.ticket();
    await w.call("GET", `/phone?ticket=${ticket}`, undefined, { upgrade: "websocket" });
    const phoneSocket = w.sockets.find((s) => s.tags.includes("phone"))!;
    const s = (w.down().at(-1) as { s: string }).s;
    await w.room.heard(phoneSocket.tags, "sealed-from-phone");
    expect(w.down().at(-1)).toEqual({ t: "from", s, m: "sealed-from-phone" });
    await w.up({ t: "to", s, m: "sealed-from-mac" });
    expect(phoneSocket.sent).toEqual(["sealed-from-mac"]);
    w.room.gone(phoneSocket.tags);
    expect(w.down().at(-1)).toEqual({ t: "leave", s });
  });

  it("a Mac gone closes its phones", async () => {
    const w = await world();
    const p = await paired(w);
    const { ticket } = await p.ticket();
    await w.call("GET", `/phone?ticket=${ticket}`, undefined, { upgrade: "websocket" });
    const host = w.hostSocket();
    host.close(1000);
    w.room.gone(host.tags);
    expect(w.sockets.find((s) => s.tags.includes("phone"))!.closed).toBe(4001);
  });

  it("gives ICE servers to a ticket, and to the Mac", async () => {
    const w = await world();
    const p = await paired(w);
    const { ticket } = await p.ticket();
    expect(await (await w.call("POST", "/ice", undefined, { authorization: `Bearer ${ticket}` })).json()).toEqual({ iceServers: STUN });
    await w.up({ t: "ice" });
    expect(w.down().at(-1)).toEqual({ t: "ice", servers: STUN });
  });
});

describe("the inbox", () => {
  it("keeps the last pushes for a known phone, once", async () => {
    const w = await world();
    const p = await paired(w);
    for (let i = 0; i < INBOX_MAX + 5; i++) await w.up({ t: "push", device: p.device, blob: `blob${i}` });
    await w.up({ t: "push", device: "unknown_device_id_1234", blob: "lost" });
    const { ticket } = await p.ticket();
    const read = async () => (await (await w.call("GET", "/inbox", undefined, { authorization: `Bearer ${ticket}` })).json() as { pushes: { blob: string }[] }).pushes;
    const first = await read();
    expect(first).toHaveLength(INBOX_MAX);
    expect(first[0]!.blob).toBe("blob5");
    expect(await read()).toEqual([]);
  });
});

describe("TURN", () => {
  it("asks Cloudflare Realtime for an hour's servers, and falls back to STUN", async () => {
    let asked: { url: string; init: RequestInit } | null = null;
    const servers = [{ urls: ["turn:turn.cloudflare.com:3478?transport=udp"], username: "u", credential: "c" }];
    const got = await iceServers({ TURN_KEY_ID: "key1", TURN_KEY_API_TOKEN: "secret" }, (async (url: string, init: RequestInit) => {
      asked = { url, init };
      return Response.json({ iceServers: servers }, { status: 201 });
    }) as never);
    expect(got).toEqual(servers);
    expect(asked!.url).toBe("https://rtc.live.cloudflare.com/v1/turn/keys/key1/credentials/generate-ice-servers");
    expect(JSON.parse(asked!.init.body as string)).toEqual({ ttl: 3600 });
    expect(await iceServers({})).toEqual(STUN);
    expect(await iceServers({ TURN_KEY_ID: "k", TURN_KEY_API_TOKEN: "s" }, (async () => new Response("", { status: 500 })) as never)).toEqual(STUN);
  });
});
