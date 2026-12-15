// Private links: Opal's UI or a helper's screen on the owner's own worker, for five minutes, for one browser.
// Asked from a card in the owner's chat; gone when the owner presses Done or the time is up. plan/52-private-links.md.
import { LINK_COOKIE, LINK_MS, linkCarries, linkJoins, type LinkKind, type LinkState, type Nudge } from "@egg/schema";
import { addLink, allLinks, claimLink, dropLink, linkById, linkBySession, linkByToken, type LinkCard, type LinkRow } from "../store/links.ts";
import type { Sql } from "../store/sql.ts";
import { doorPage, endedPage, screenPage } from "./pages.ts";
import { Tunnel, UNKEPT, type Wire } from "./relay.ts";

export type LinkWant = { kind: "screen"; hatchling: string; card: LinkCard | null } | { kind: "opal"; deep: string };
/** `asleep`: Opal on the Mac did not answer. `off`: this cloud hosts no links. */
export type LinkMade = { ok: true; url: string } | { ok: false; reason: "asleep" | "off" };

export type LinksDeps = {
  sql: Sql;
  /** Can this hub host links? Shared copies need an Opal account. */
  own(): boolean;
  /** The worker's public address, once a chat app has been connected through it. */
  origin(): string | null;
  /** How many local halves listen for a nudge. */
  listeners(): number;
  nudge(message: Nudge): void;
  wakeAt(ms: number): void;
  name(hatchling: string): Promise<string>;
  /** A socket to that helper's cloud screen, with control. */
  screen(hatchling: string): Promise<Wire | null>;
  /** The worker's half of a socket a browser or the Mac asked for, and the answer that hands over the other half. */
  upgrade(protocol: string | null): { server: Wire; response: Response };
  /** The owner pressed Done on a screen asked from a card. */
  done(card: LinkCard): Promise<void>;
  now(): number;
  /** How long the Mac has to open its tunnel. */
  waitMs?: number;
};

const DOOR = /^\/l\/([\w-]{20,})$/;
const TUNNEL = /^\/links\/([\w-]+)\/tunnel$/;
const WAIT_MS = 8_000;

const random = (bytes: number): string => btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(bytes)))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const hash = async (text: string): Promise<string> =>
  Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text))), (b) => b.toString(16).padStart(2, "0")).join("");
const cookieOf = (request: Request): string | null => new RegExp(`(?:^|;\\s*)${LINK_COOKIE}=([\\w-]+)`).exec(request.headers.get("cookie") ?? "")?.[1] ?? null;
const cookie = (value: string, seconds: number): string => `${LINK_COOKIE}=${value}; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=${Math.max(0, Math.ceil(seconds))}`;
const FORGET = { "set-cookie": cookie("", 0) };
const said = (status: number, body: unknown, headers: Record<string, string> = {}): Response => Response.json(body, { status, headers: { ...UNKEPT, ...headers } });
const to = (location: string, headers: Record<string, string> = {}): Response => new Response(null, { status: 303, headers: { ...UNKEPT, location, ...headers } });
const wantsSocket = (request: Request): boolean => request.headers.get("upgrade")?.toLowerCase() === "websocket";
const offered = (request: Request): string[] => (request.headers.get("sec-websocket-protocol") ?? "").split(",").map((p) => p.trim()).filter(Boolean);
/** Where in Opal a link may open: a path of its own, never another site. */
export const deepOf = (deep: string): string => (/^\/(?!\/)[^\\\s]*$/.test(deep) && !/^\/l(\/|$)/.test(deep) ? deep : "/");

export class Links {
  readonly #tunnels = new Map<string, Tunnel>();
  readonly #wires = new Map<string, Set<Wire>>();
  readonly #waiters = new Map<string, (opened: boolean) => void>();
  readonly #timers = new Map<string, ReturnType<typeof setTimeout>>();

  private readonly d: LinksDeps;

  constructor(deps: LinksDeps) { this.d = deps; }

  on(): boolean { return this.d.own() && this.d.origin() !== null; }

  /** A new link. It ends every earlier one: there is one at a time. */
  async make(want: LinkWant): Promise<LinkMade> {
    const origin = this.d.origin();
    if (!this.d.own() || !origin) return { ok: false, reason: "off" };
    if (want.kind === "opal" && this.d.listeners() === 0) return { ok: false, reason: "asleep" };
    const name = want.kind === "screen" ? `${await this.d.name(want.hatchling)}'s screen` : "Opal";
    for (const row of allLinks(this.d.sql)) this.end(row.id);
    const id = `lk_${random(9)}`;
    const token = random(32);
    const expires = this.d.now() + LINK_MS;
    addLink(this.d.sql, {
      id, token: await hash(token), session: null, kind: want.kind, name, expires,
      hatchling: want.kind === "screen" ? want.hatchling : null,
      deep: want.kind === "opal" ? deepOf(want.deep) : "/l/",
      card: want.kind === "screen" && want.card ? JSON.stringify(want.card) : null,
    });
    this.d.wakeAt(expires);
    this.#watch(id, expires);
    if (want.kind === "opal") {
      // The address goes out only once the Mac is behind it.
      const opened = new Promise<boolean>((resolve) => {
        const timer = setTimeout(() => resolve(false), this.d.waitMs ?? WAIT_MS);
        this.#waiters.set(id, (ok) => { clearTimeout(timer); resolve(ok); });
      });
      this.d.nudge({ type: "link", id, until: expires });
      const ok = await opened;
      this.#waiters.delete(id);
      if (!ok) { this.end(id); return { ok: false, reason: "asleep" }; }
    }
    return { ok: true, url: `${origin}/l/${token}` };
  }

  /** Which kind of link that browser holds, for the worker to know where its request goes. */
  async kind(session: string): Promise<LinkKind | null> {
    return linkBySession(this.d.sql, await hash(session), this.d.now())?.kind ?? null;
  }

  /** Everything a browser asks through a link. */
  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    const path = url.pathname;
    const now = this.d.now();
    const held = cookieOf(request);
    const mine = held ? linkBySession(this.d.sql, await hash(held), now) : null;
    const gone = held && !mine ? FORGET : {};
    const door = DOOR.exec(path);
    if (door) return this.#door(request, await hash(door[1]!), mine, now);
    if (path === "/l" || path.startsWith("/l/")) {
      if (!mine) return path === "/l/state" ? said(404, { error: "ended" }, gone) : endedPage(gone);
      if (path === "/l/state" && request.method === "GET") return said(200, { kind: mine.kind, name: mine.name, until: new Date(mine.expires).toISOString() } satisfies LinkState);
      if (path === "/l/done" && request.method === "POST") return this.#done(mine);
      if (path === "/l/screen" && mine.kind === "screen" && wantsSocket(request)) return this.#screen(request, mine);
      if ((path === "/l" || path === "/l/") && request.method === "GET") return mine.kind === "screen" ? screenPage(mine.name) : to(mine.deep);
      return endedPage();
    }
    if (mine?.kind !== "opal") return endedPage(gone);
    if (!linkCarries(path)) return said(403, { error: "Not through a link" });
    const tunnel = this.#tunnels.get(mine.id);
    if (!wantsSocket(request)) return tunnel?.open ? tunnel.fetch(request, path + url.search) : said(503, { error: "The Mac is not answering" });
    if (!linkJoins(path)) return said(403, { error: "Not through a link" });
    if (!tunnel?.open) return said(503, { error: "The Mac is not answering" });
    const protocols = offered(request);
    const { server, response } = this.d.upgrade(protocols[0] ?? null);
    this.#hold(mine.id, server);
    tunnel.socket(server, path + url.search, protocols);
    return response;
  }

  /** The Mac opens its tunnel, at /links/<id>/tunnel. The worker has checked its token. */
  tunnel(request: Request): Response {
    const id = TUNNEL.exec(new URL(request.url).pathname)?.[1] ?? "";
    const row = linkById(this.d.sql, id, this.d.now());
    if (!row || row.kind !== "opal") return said(404, { error: "ended" });
    if (!wantsSocket(request)) return said(426, { error: "websocket only" });
    const { server, response } = this.d.upgrade(null);
    const before = this.#tunnels.get(id);
    const tunnel: Tunnel = new Tunnel(server, () => { if (this.#tunnels.get(id) === tunnel) this.#tunnels.delete(id); });
    this.#tunnels.set(id, tunnel);
    before?.close();
    this.#watch(id, row.expires);
    this.#waiters.get(id)?.(true);
    return response;
  }

  /** The link is destroyed: nothing answers at its address, and what was open through it closes. */
  end(id: string): void {
    dropLink(this.d.sql, id);
    clearTimeout(this.#timers.get(id));
    this.#timers.delete(id);
    const tunnel = this.#tunnels.get(id);
    this.#tunnels.delete(id);
    tunnel?.close();
    for (const wire of this.#wires.get(id) ?? []) { try { wire.close(1000, "over"); } catch { /* already closed */ } }
    this.#wires.delete(id);
    this.#waiters.get(id)?.(false);
  }

  /** Ends what is past its time. Returns when the next one ends, for the alarm. */
  due(): number | null {
    const now = this.d.now();
    let next: number | null = null;
    for (const row of allLinks(this.d.sql)) {
      if (row.expires <= now) this.end(row.id);
      else next = next === null ? row.expires : Math.min(next, row.expires);
    }
    return next;
  }

  async #door(request: Request, token: string, mine: LinkRow | null, now: number): Promise<Response> {
    const row = linkByToken(this.d.sql, token, now);
    if (!row) return endedPage();
    // Opened once already: only the browser that opened it comes back in.
    if (row.session !== null) return mine?.id === row.id ? to(row.deep) : endedPage();
    if (request.method !== "POST") return doorPage(row.name);
    const session = random(32);
    const claimed = claimLink(this.d.sql, token, await hash(session), now);
    if (!claimed) return endedPage();
    return to(claimed.deep, { "set-cookie": cookie(session, (claimed.expires - now) / 1000) });
  }

  async #done(row: LinkRow): Promise<Response> {
    this.end(row.id);
    if (row.kind === "screen" && row.card) {
      try { await this.d.done(JSON.parse(row.card) as LinkCard); } catch { /* the card stays to answer */ }
    }
    return said(200, { ok: true }, FORGET);
  }

  /** The browser's socket and the helper's screen, joined for as long as the link lives. */
  async #screen(request: Request, row: LinkRow): Promise<Response> {
    const machine = row.hatchling ? await this.d.screen(row.hatchling).catch(() => null) : null;
    if (!machine) return said(503, { error: "The screen is not up" });
    if (!linkById(this.d.sql, row.id, this.d.now())) { machine.close(1000); return said(404, { error: "ended" }); }
    const { server, response } = this.d.upgrade(offered(request).includes("binary") ? "binary" : null);
    const join = (from: Wire, other: Wire): void => {
      from.addEventListener("message", (event) => { try { other.send(event.data as string | ArrayBuffer); } catch { /* closing */ } });
      const end = (): void => { try { other.close(1000); } catch { /* already closed */ } };
      from.addEventListener("close", end);
      from.addEventListener("error", end);
    };
    join(server, machine);
    join(machine, server);
    this.#hold(row.id, server);
    this.#hold(row.id, machine);
    return response;
  }

  #hold(id: string, wire: Wire): void {
    const set = this.#wires.get(id) ?? new Set<Wire>();
    this.#wires.set(id, set);
    set.add(wire);
    wire.addEventListener("close", () => void set.delete(wire));
  }

  /** While a socket is open the object stays awake, and ends the link on time by itself. */
  #watch(id: string, expires: number): void {
    if (this.#timers.has(id)) return;
    this.#timers.set(id, setTimeout(() => { this.#timers.delete(id); this.due(); }, Math.max(0, expires - this.d.now()) + 25));
  }
}
