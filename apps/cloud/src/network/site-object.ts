// One published thing: its settings, and the room where people are in it together. Sockets hibernate, so an
// idle room costs nothing. The object relays and keeps Yjs updates as they come; it never holds the document.
import { DurableObject } from "cloudflare:workers";
import { ROOM_AWARENESS, ROOM_UPDATE, roleOf, roomKeyOf, Site as SiteSchema, type Account, type RoomText, type Site as SiteT, type SitePatch, type SiteRole } from "@egg/schema";
import type { Sql } from "../store/sql.ts";
import { shardName, shardOf } from "./directory.ts";
import { countAt, countHere } from "./presence.ts";
import { addUpdate, COMPACT_AFTER, compact, getData, getSite, migrateSite, mineGet, mineSet, putData, putSite, seatAt, updateCount, updates, wipe } from "./site-store.ts";
import { randomId } from "./token.ts";

/** `room`: the table this one is at. None: the room everyone who opens the thing shares. */
type Peer = { peer: string; account: Account | null; role: SiteRole; clients: number[]; seed: boolean; away?: boolean; room?: string };
const roomOf = (peer: Peer | null): string => peer?.room ?? "";
/** A table opened for a share in the world is named by the share: the world is told how many are at it. */
const sharedTable = (room: string): boolean => room.startsWith("sh_");
const COLOURS = ["#4d6bfa", "#f2762e", "#1fa971", "#e8479b", "#8a5cf6", "#e0a100", "#12a5a5", "#e5484d"];
const colourOf = (peer: string): string => COLOURS[[...peer].reduce((n, c) => n + c.charCodeAt(0), 0) % COLOURS.length]!;
const MAX_FRAME = 4 * 1024 * 1024;
const MAX_PEERS = 200;

export class Site extends DurableObject<Env> {
  #sql: Sql;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.#sql = { exec: (query, ...params) => ctx.storage.sql.exec(query, ...(params as SqlStorageValue[])).toArray() as never[] };
    migrateSite(this.#sql);
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair("ping", "pong"));
  }

  site(): SiteT | null { return getSite(this.#sql); }
  data(): unknown { return getData(this.#sql); }
  /** The thing as its owner lists it: with how many people have it open in front of them now. Sockets asleep are counted without waking. */
  listed(): { site: SiteT; here: number } | null {
    const site = getSite(this.#sql);
    return site ? { site, here: countHere(this.ctx.getWebSockets().map((s) => s.deserializeAttachment() as Peer | null)) } : null;
  }
  /** How many people are at one table now. */
  roomCount(room: string, but?: WebSocket): number {
    return countAt(this.ctx.getWebSockets().filter((s) => s !== but).map((s) => s.deserializeAttachment() as Peer | null), room);
  }
  /** Someone sat down at a shared table, or left it: the world shows the count on the game above its host. */
  #seated(site: string, room: string, but?: WebSocket): void {
    if (!sharedTable(room)) return;
    this.ctx.waitUntil(this.env.WORLD.getByName("public").table(site, room, this.roomCount(room, but)).catch(() => undefined));
  }

  /** Publishing, the first time or again. What the owner set from the app (who edits, the people) is kept. */
  async publish(next: SiteT, data: unknown): Promise<SiteT> {
    const was = getSite(this.#sql);
    const site = SiteSchema.parse(was ? { ...next, edit: was.edit, editors: was.editors, createdAt: was.createdAt, version: was.version + 1, thumb: was.thumb } : next);
    putSite(this.#sql, site);
    putData(this.#sql, data);
    await this.#relist(site);
    return site;
  }

  async patch(patch: SitePatch, now: string): Promise<SiteT | null> {
    const was = getSite(this.#sql);
    if (!was) return null;
    const site = SiteSchema.parse({ ...was, ...patch, updatedAt: now });
    putSite(this.#sql, site);
    await this.#relist(site);
    // Who may edit can have changed under those who are here: they come back in and are asked again.
    if (patch.edit !== undefined || patch.editors !== undefined) for (const socket of this.ctx.getWebSockets()) socket.close(4001, "settings changed");
    return site;
  }

  /** Its picture changed: the stamp is new, so nobody shows the old one. */
  async pictured(stamp: string): Promise<SiteT | null> {
    const was = getSite(this.#sql);
    if (!was) return null;
    const site = SiteSchema.parse({ ...was, thumb: stamp });
    putSite(this.#sql, site);
    await this.#relist(site);
    return site;
  }

  async destroy(): Promise<void> {
    const was = getSite(this.#sql);
    if (was) await this.env.DIRECTORY.getByName(shardName(shardOf(was.id))).remove(was.id);
    if (was?.visibility === "public") await this.env.WORLD.getByName("public").touched();
    for (const socket of this.ctx.getWebSockets()) socket.close(4004, "gone");
    wipe(this.#sql);
  }

  async #relist(site: SiteT): Promise<void> {
    const shard = this.env.DIRECTORY.getByName(shardName(shardOf(site.id)));
    if (site.visibility === "public") await shard.add({ id: site.id, title: site.title, about: site.about, owner: site.owner.name, kind: site.kind, together: site.together, updatedAt: site.updatedAt, thumb: site.thumb, topics: site.topics });
    else await shard.remove(site.id);
    // Where it stands in the world, or that it no longer does.
    await this.env.WORLD.getByName("public").touched();
  }

  /** The room. The worker has already read who is asking and says so in a header. */
  override async fetch(request: Request): Promise<Response> {
    const site = getSite(this.#sql);
    if (!site) return new Response("gone", { status: 404 });
    if (request.headers.get("Upgrade")?.toLowerCase() !== "websocket") return new Response("websocket only", { status: 426 });
    if (this.ctx.getWebSockets().length >= MAX_PEERS) return new Response("full", { status: 503 });
    const header = request.headers.get("x-egg-account");
    const account = header ? (JSON.parse(decodeURIComponent(header)) as Account) : null;
    if (site.login === "egg" && !account) return new Response("sign in", { status: 401 });
    const room = roomKeyOf(new URL(request.url).searchParams.get("room"));
    if (room === null) return new Response("not a table", { status: 400 });
    const peers = this.ctx.getWebSockets().map((s) => s.deserializeAttachment() as Peer);
    // The first one into an empty document writes the published text into it. Only one is asked. A table starts empty.
    const seed = !room && site.together && site.kind === "document" && updateCount(this.#sql) === 0 && !peers.some((p) => p.seed);
    if (room && !seatAt(this.#sql, room, Date.now(), new Set(peers.map(roomOf)))) return new Response("full", { status: 503 });
    // At a table, whoever is signed in plays: it was opened for them. A guest watches, unless anyone may edit the thing.
    const role = room && account && roleOf(site, account) === "view" ? "edit" : roleOf(site, account);
    const me: Peer = { peer: randomId(8), account, role, clients: [], seed, ...(room ? { room } : {}) };
    const [client, server] = Object.values(new WebSocketPair()) as [WebSocket, WebSocket];
    this.ctx.acceptWebSocket(server);
    server.serializeAttachment(me);
    this.#say(server, { type: "hello", me: account, role: me.role, color: colourOf(me.peer), seed, peer: me.peer });
    if (site.together) for (const update of updates(this.#sql, room)) server.send(frame(ROOM_UPDATE, update));
    this.#say(server, { type: "synced" });
    this.#seated(site.id, room);
    return new Response(null, { status: 101, webSocket: client });
  }

  override webSocketMessage(socket: WebSocket, message: string | ArrayBuffer): void {
    const me = socket.deserializeAttachment() as Peer;
    if (typeof message !== "string") {
      const data = new Uint8Array(message);
      if (data.length < 2 || data.length > MAX_FRAME) return;
      if (data[0] === ROOM_AWARENESS) return this.#others(socket, message);
      if (data[0] !== ROOM_UPDATE || !getSite(this.#sql)?.together) return;
      if (me.role === "view" && !me.seed) return;
      if (me.seed) socket.serializeAttachment({ ...me, seed: false });
      addUpdate(this.#sql, data.subarray(1), roomOf(me));
      if (updateCount(this.#sql, roomOf(me)) > COMPACT_AFTER) compact(this.#sql, roomOf(me));
      return this.#others(socket, message);
    }
    if (message.length > 256 * 1024) return;
    let text: RoomText;
    try { text = JSON.parse(message) as RoomText; } catch { return; }
    if (text.type === "clients") socket.serializeAttachment({ ...me, clients: text.clients.slice(0, 4).map(Number) });
    else if (text.type === "here") socket.serializeAttachment({ ...me, away: text.on !== true });
    else if (text.type === "event" && me.role !== "view") this.#others(socket, JSON.stringify({ type: "event", from: me.peer, name: String(text.name).slice(0, 80), data: text.data } satisfies RoomText));
    else if (text.type === "mine") {
      if (!me.account) return this.#say(socket, { type: "mine:result", id: text.id, value: null });
      const key = String(text.key ?? "");
      const value = text.op === "set" ? mineSet(this.#sql, me.account.id, key, text.value) : mineGet(this.#sql, me.account.id, key);
      this.#say(socket, { type: "mine:result", id: text.id, value });
    }
  }

  override webSocketClose(socket: WebSocket, code: number): void {
    const me = socket.deserializeAttachment() as Peer | null;
    if (me?.clients.length) this.#others(socket, JSON.stringify({ type: "left", clients: me.clients } satisfies RoomText));
    try { socket.close(code === 1005 || code === 1006 ? 1000 : code); } catch { /* already closed */ }
    const site = me?.room ? getSite(this.#sql) : null;
    if (site) this.#seated(site.id, roomOf(me), socket);
  }
  override webSocketError(socket: WebSocket): void { this.webSocketClose(socket, 1011); }

  #say(socket: WebSocket, text: RoomText): void { try { socket.send(JSON.stringify(text)); } catch { /* left */ } }
  /** Everyone else at the same table: what is written and said at one table stays at it. */
  #others(from: WebSocket, message: string | ArrayBuffer): void {
    const room = roomOf(from.deserializeAttachment() as Peer | null);
    for (const socket of this.ctx.getWebSockets()) {
      if (socket === from || roomOf(socket.deserializeAttachment() as Peer | null) !== room) continue;
      try { socket.send(message); } catch { /* left */ }
    }
  }
}

function frame(kind: number, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(data.length + 1);
  out[0] = kind;
  out.set(data, 1);
  return out;
}
