// One Mac's room: where its phones pair, get tickets and reach it. The room pins the first host key that opened it,
// keeps codes only as hashes, and passes what a phone and its Mac say without reading it. The Durable Object around
// it (object.ts) keeps the sockets, which hibernate. plan/57-phone-app.md.
import {
  codeHash, FRESH_MS, hostText, idOf, type HostDown, type HostUp, type IceServer, MOBILE_ID, PAIR_MS, randomB64u, ROOM_KEY, TICKET_S, ticketText,
} from "@egg/schema/mobile";
import { isDeviceKey, verifyDevice, verifyHost } from "@egg/schema/mobile-seal";
import type { Sql } from "../store/sql.ts";
import {
  addPhone, askPair, dropPhone, endPair, keepPush, openPair, pairByHash, pairOf, phoneIds, phoneOf, phoneSeen, roomGet, roomSet, takePushes,
} from "../store/mobile.ts";
import { makeTicketKey, readTicket, readTicketKey, signTicket, type TicketKey } from "./ticket.ts";

export type RoomSocket = { send(data: string): void; close(code?: number, reason?: string): void };
export type RoomDeps = {
  sql: Sql;
  now(): number;
  /** A new socket kept under these tags, and the answer that hands its other end over. */
  accept(tags: string[]): { socket: RoomSocket; response: Response };
  /** The sockets kept under a tag. */
  sockets(tag: string): RoomSocket[];
  ice(): Promise<IceServer[]>;
};

const HOST = "host";
const PHONE = "phone";
/** What one message between a phone and its Mac may be. */
const MAX_M = 1024 * 1024;

const answer = (body: unknown, status = 200): Response => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });
const no = (status: number, error: string): Response => answer({ error }, status);
const bearer = (request: Request): string => /^Bearer (.+)$/.exec(request.headers.get("authorization") ?? "")?.[1] ?? "";
const fresh = (at: number, last: number, now: number): boolean => Number.isSafeInteger(at) && Math.abs(now - at) <= FRESH_MS && at > last;

async function jsonOf(request: Request): Promise<Record<string, unknown> | null> {
  try { const body = await request.json(); return body && typeof body === "object" ? body as Record<string, unknown> : null; } catch { return null; }
}

export class Room {
  #d: RoomDeps;
  #key: Promise<TicketKey> | null = null;

  constructor(deps: RoomDeps) { this.#d = deps; }

  /** `/m/<mac>/...`. Anything else is not this room's. */
  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    const m = /^\/m\/([^/]+)(\/.*)$/.exec(url.pathname);
    if (!m || !MOBILE_ID.test(m[1]!)) return no(404, "Nothing here");
    const mac = m[1]!, path = m[2]!, method = request.method;
    if (method === "GET" && path === "/host") return this.#host(request, mac);
    if (method === "POST" && path === "/pair") return this.#pair(request);
    const asked = /^\/pair\/([\w-]{1,40})$/.exec(path);
    if (method === "GET" && asked) return this.#paired(asked[1]!);
    if (method === "POST" && path === "/ticket") return this.#ticket(request, mac);
    if (method === "GET" && path === "/jwks") return answer({ keys: [(await this.#ticketKey()).jwk] });
    if (method === "GET" && path === "/phone") return this.#phone(request, mac, url.searchParams.get("ticket") ?? "");
    if (method === "POST" && path === "/ice") return (await this.#device(mac, bearer(request))) ? answer({ iceServers: await this.#d.ice() }) : no(401, "No ticket");
    if (method === "GET" && path === "/inbox") {
      const device = await this.#device(mac, bearer(request));
      return device ? answer({ pushes: takePushes(this.#d.sql, device, this.#d.now()) }) : no(401, "No ticket");
    }
    return no(404, "Nothing here");
  }

  /** What the Mac said on its socket. */
  async heard(tags: string[], data: string): Promise<void> {
    if (tags.includes(HOST)) {
      let up: HostUp;
      try { up = JSON.parse(data) as HostUp; } catch { return; }
      return this.#hostSaid(up);
    }
    const s = tags.find((t) => t.startsWith("s:"))?.slice(2);
    if (!s || data.length > MAX_M || data === "ping") return;
    this.#toHost({ t: "from", s, m: data });
  }

  /** A socket closed. A Mac gone leaves its phones nothing to talk to. */
  gone(tags: string[]): void {
    if (tags.includes(HOST)) {
      if (this.#d.sockets(HOST).length) return;
      for (const phone of this.#d.sockets(PHONE)) { try { phone.close(4001, "asleep"); } catch { /* already closed */ } }
      return;
    }
    const s = tags.find((t) => t.startsWith("s:"))?.slice(2);
    if (s) this.#toHost({ t: "leave", s });
  }

  #ticketKey(): Promise<TicketKey> {
    this.#key ??= (async () => {
      const kept = roomGet(this.#d.sql, "ticket-key");
      if (kept) return readTicketKey(kept);
      const made = await makeTicketKey();
      roomSet(this.#d.sql, "ticket-key", made.kept);
      return made.key;
    })();
    return this.#key;
  }

  #epoch(): number { return Number(roomGet(this.#d.sql, "epoch") ?? 0); }

  #toHost(down: HostDown): boolean {
    const host = this.#d.sockets(HOST)[0];
    if (!host) return false;
    try { host.send(JSON.stringify(down)); return true; } catch { return false; }
  }

  async #host(request: Request, mac: string): Promise<Response> {
    if (request.headers.get("upgrade")?.toLowerCase() !== "websocket") return no(426, "A socket");
    const key = request.headers.get("x-opal-key") ?? "", at = Number(request.headers.get("x-opal-at")), sig = request.headers.get("x-opal-sig") ?? "";
    const pinned = roomGet(this.#d.sql, "host");
    const ok = (pinned ? key === pinned : (await idOf(key).catch(() => "")) === mac)
      && fresh(at, Number(roomGet(this.#d.sql, "host-at") ?? 0), this.#d.now())
      && (await verifyHost(key, hostText(mac, at), sig));
    if (!ok) return no(401, "Not this Mac");
    if (!pinned) roomSet(this.#d.sql, "host", key);
    roomSet(this.#d.sql, "host-at", String(at));
    // A new socket from the Mac replaces the one before.
    for (const old of this.#d.sockets(HOST)) { try { old.close(4000, "replaced"); } catch { /* already closed */ } }
    const { socket, response } = this.#d.accept([HOST]);
    socket.send(JSON.stringify({ t: "hello", devices: phoneIds(this.#d.sql) } satisfies HostDown));
    return response;
  }

  async #pair(request: Request): Promise<Response> {
    const body = await jsonOf(request);
    const code = typeof body?.code === "string" ? body.code : "", pub = typeof body?.pub === "string" ? body.pub : "";
    const name = (typeof body?.name === "string" ? body.name : "").replace(/\s+/g, " ").trim().slice(0, 40) || "Phone";
    if (!code || code.length > 64 || !(await isDeviceKey(pub))) return no(400, "Bad pairing");
    const pair = pairByHash(this.#d.sql, await codeHash(code));
    if (!pair || pair.state !== "open" || pair.until < this.#d.now()) return no(404, "No such code");
    // With the Mac asleep the code is not used up: the owner can try again once it wakes.
    if (!this.#d.sockets(HOST).length) return no(503, "asleep");
    askPair(this.#d.sql, pair.id, pub, name);
    this.#toHost({ t: "asked", pair: pair.id, pub, name });
    return answer({ pair: pair.id }, 202);
  }

  #paired(id: string): Response {
    const pair = pairOf(this.#d.sql, id);
    if (!pair || pair.state === "open") return no(404, "No such pairing");
    if (pair.state === "asked") return answer({ state: pair.until + FRESH_MS < this.#d.now() ? "refused" : "waiting" });
    return answer(pair.state === "admitted" ? { state: "admitted", device: pair.device } : { state: "refused" });
  }

  async #ticket(request: Request, mac: string): Promise<Response> {
    const body = await jsonOf(request);
    const device = typeof body?.device === "string" ? body.device : "", at = Number(body?.at), sig = typeof body?.sig === "string" ? body.sig : "";
    const phone = phoneOf(this.#d.sql, device);
    const now = this.#d.now();
    if (!phone || !fresh(at, phone.last_at, now) || !(await verifyDevice(phone.pub, ticketText(mac, device, at), sig))) return no(401, "Not a phone of this Mac");
    phoneSeen(this.#d.sql, device, at);
    const iat = Math.floor(now / 1000);
    const ticket = await signTicket(await this.#ticketKey(), { iss: "opal-room", aud: mac, sub: device, iat, exp: iat + TICKET_S, ep: this.#epoch(), jti: randomB64u(12) });
    return answer({ ticket, exp: iat + TICKET_S });
  }

  /** The phone a ticket is for, if it is this room's, still good and its phone still admitted. */
  async #device(mac: string, ticket: string): Promise<string | null> {
    if (!ticket) return null;
    const claims = await readTicket(await this.#ticketKey(), ticket);
    if (!claims || claims.aud !== mac || claims.exp * 1000 <= this.#d.now() || claims.ep !== this.#epoch()) return null;
    return phoneOf(this.#d.sql, claims.sub) ? claims.sub : null;
  }

  async #phone(request: Request, mac: string, ticket: string): Promise<Response> {
    if (request.headers.get("upgrade")?.toLowerCase() !== "websocket") return no(426, "A socket");
    const device = await this.#device(mac, ticket);
    if (!device) return no(401, "No ticket");
    if (!this.#d.sockets(HOST).length) return no(503, "asleep");
    const s = randomB64u(12);
    const { response } = this.#d.accept([PHONE, `s:${s}`, `d:${device}`]);
    this.#toHost({ t: "join", s, device });
    return response;
  }

  async #hostSaid(up: HostUp): Promise<void> {
    const sql = this.#d.sql, now = this.#d.now();
    switch (up.t) {
      case "pair":
        if (typeof up.hash === "string" && /^[0-9a-f]{64}$/.test(up.hash)) openPair(sql, randomB64u(16), up.hash, Math.min(Number(up.until) || 0, now + PAIR_MS), now);
        return;
      case "admit": {
        const pair = pairOf(sql, up.pair);
        // The owner has a minute past the code's time to press the number.
        if (!pair || pair.state !== "asked" || pair.until + FRESH_MS < now || !pair.pub || (await idOf(pair.pub)) !== up.device) return;
        addPhone(sql, { id: up.device, pub: pair.pub, name: pair.name ?? "Phone", added: now });
        return endPair(sql, pair.id, "admitted", up.device);
      }
      case "refuse":
        if (pairOf(sql, up.pair)?.state === "asked") endPair(sql, up.pair, "refused", null);
        return;
      case "forget":
        dropPhone(sql, up.device);
        roomSet(sql, "epoch", String(this.#epoch() + 1));
        for (const phone of this.#d.sockets(`d:${up.device}`)) { try { phone.close(4003, "forgotten"); } catch { /* already closed */ } }
        return;
      case "to":
        if (typeof up.m === "string" && up.m.length <= MAX_M) { try { this.#d.sockets(`s:${up.s}`)[0]?.send(up.m); } catch { /* closing */ } }
        return;
      case "leave":
        for (const phone of this.#d.sockets(`s:${up.s}`)) { try { phone.close(1000, "left"); } catch { /* already closed */ } }
        return;
      case "push":
        if (typeof up.blob === "string" && up.blob.length <= 8192 && phoneOf(sql, up.device)) keepPush(sql, up.device, up.blob, now);
        return;
      case "ice":
        this.#toHost({ t: "ice", servers: await this.#d.ice() });
        return;
    }
  }
}

/** What the room says to a phone itself, beside what the Mac sends it. */
export const roomSays = (what: string): string => JSON.stringify({ [ROOM_KEY]: what });
