// The world: where every public thing stands, and the room everyone in it shares (plan/35-world.md).
// Sockets hibernate. The room is in memory and is made again from what each socket remembers of its person.
import { DurableObject } from "cloudflare:workers";
import { DIRECTORY_SHARDS, type Account, type SiteCard } from "@egg/schema";
import type { MiniMotion, OwnLive, OwnLiveSeen, OwnMini, Vec } from "@egg/schema/own-world";
import type { WorldPost, WorldPostMine, WorldPostPut, WorldPostPutResult, WorldPostRead } from "@egg/schema/world-posts";
import { tidy, WORLD_TALK, type CellRange, type WorldSend, type WorldStream, type WorldTell, type WorldThing } from "@egg/schema/world";
import { shardName } from "../network/directory.ts";
import { randomId } from "../network/token.ts";
import { bandOf, findLives, livesIn, nearest, placed, seenLive, staleLives, tidyMini, type At, type Lived } from "../own/lives.ts";
import type { Sql } from "../store/sql.ts";
import { ADMISSION_HEADER, Admissions, publicRoom, ROOM_DIRECTORY, ROOM_LIMIT, roomNumber, type SeatRequest } from "./admission.ts";
import { pillarsOf, topicsAndEdges } from "./graph.ts";
import { layWorld, type Listed } from "./layout.ts";
import { dropPost, findPosts, listedPosts, listPosts, migratePosts, minePosts, putPost, readPost, type Refused } from "./posts.ts";
import { Room } from "./room.ts";
import { fromOf, Gates, guestMayEnter, nameTaken, WORLD_RATES } from "./guard.ts";
import { builtOf, cellsOf, dropLive, keepLive, keepMini, keepOpens, livesOf, migrateWorld, miniKeyOf, miniOfLive, openOnce, opensOf, placesOf, putLayout, streamOf, type Built } from "./store.ts";

/** `from`: a short hash of where they connect from (guard.ts). */
type Kept = { id: string; name: string; guest: boolean; x: number; y: number; z: number; heading: number; here: boolean; look?: string; from?: string; ticket?: string };
const MAX_FRAME = 96 * 1024;
const SAVE_MS = 3000;
const REBUILD_SOON_MS = 3000;
const REBUILD_LATER_MS = 60_000;
const SLICE = 2000;
const DAY_MS = 86_400_000;
/** The people inside a live world are asked after no more often than this, and only for the few worlds a viewer is nearest. */
const DOTS_MS = 900;
const NEAR_MOST = 6;

/** A thing with no topics still stands somewhere. */
export const topicsFor = (card: Pick<SiteCard, "topics" | "kind" | "together">): string[] =>
  card.topics.length ? card.topics : [card.kind === "document" ? "writing" : card.together ? "together" : "websites"];

export class World extends DurableObject<Env> {
  #sql: Sql;
  #number: number;
  #admissions?: Admissions;
  #checking = false;
  #checkedAt = 0;
  #room: Room;
  #sockets = new Map<string, WebSocket>();
  #saved = new Map<string, number>();
  #opened = new Map<string, Set<string>>();
  #gates = new Gates(WORLD_RATES);
  #building: Promise<Built> | null = null;
  #lives: Map<string, Lived>;
  /** Where the people inside each live world were when last heard, and what is being asked of it now. */
  #dots = new Map<string, { dots: Vec[]; motion?: MiniMotion; at: number; asking: Promise<void> | null }>();

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.#number = roomNumber(ctx.id.name?.split("/")[1]) ?? 1;
    this.#sql = { exec: (query, ...params) => ctx.storage.sql.exec(query, ...(params as SqlStorageValue[])).toArray() as never[] };
    if (!ctx.id.name || ctx.id.name === "public") {
      migrateWorld(this.#sql);
      migratePosts(this.#sql);
      this.#lives = livesOf(this.#sql);
    } else this.#lives = new Map();
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair("ping", "pong"));
    this.#room = new Room({ tell: (to, message) => this.#tell(to, message), now: () => Date.now(), nearby: true,
      id: (kind) => this.#number > 1 && kind === "game" ? `p_${this.#number}_${randomId(10)}` : randomId(10),
      thing: (id) => this.#number === 1 ? this.thing(id) : this.env.WORLD.getByName("public").thing(id) });
    // Woken with people still connected: they are put back where they were. What they were sharing is gone, and they are told.
    for (const socket of ctx.getWebSockets()) {
      const kept = socket.deserializeAttachment() as Kept | null;
      if (!kept) continue;
      this.#sockets.set(kept.id, socket);
      this.#room.restore(kept);
    }
    this.#room.resync();
    for (const id of this.#sockets.keys()) this.#tell(id, { type: "shares", shares: [] });
  }

  reserveSeat(request: SeatRequest): number | null {
    const seats = this.#admissions ??= new Admissions(this.#sql);
    const now = Date.now();
    if (!this.#checking && now - this.#checkedAt >= 15_000) {
      this.#checkedAt = now;
      const due = seats.due(now);
      if (due.length) {
        this.#checking = true;
        this.ctx.waitUntil(Promise.allSettled(due.map(async (room) => {
          const live = await this.env.WORLD.getByName(publicRoom(room)).liveSeats();
          seats.reconcile(room, live, now);
        })).finally(() => { this.#checking = false; }));
      }
    }
    return seats.reserve(request, now);
  }

  confirmSeat(ticket: string): boolean { return (this.#admissions ??= new Admissions(this.#sql)).confirm(ticket, Date.now()); }
  releaseSeat(ticket: string): void { (this.#admissions ??= new Admissions(this.#sql)).release(ticket); }
  roomOccupied(room: number): boolean { return (this.#admissions ??= new Admissions(this.#sql)).occupied(room); }
  liveSeats(): string[] { return [...this.#sockets.values()].flatMap(socket => (socket.deserializeAttachment() as Kept | null)?.ticket ?? []); }

  async meta(): Promise<Built & { people: number }> {
    const built = builtOf(this.#sql);
    return { ...(built.builtAt ? built : await this.rebuild()), people: [...this.#room.people.values()].filter((p) => p.here).length };
  }
  stream(range: Partial<CellRange>): WorldStream { return streamOf(this.#sql, range); }
  places(ids: string[]): Record<string, WorldThing> { return Object.fromEntries(placesOf(this.#sql, ids)); }

  /**
   * A world of someone's own has people in it (plan/36-own-worlds.md). It says so again every 20 s; its place is
   * given once and kept. With it come where its people are, and its miniature when that changed. The answer is
   * where it stands and which miniature is held here, so the world sends another when this one is not its newest.
   */
  ownLive(summary: OwnLive, more: { relocate?: boolean; mini?: OwnMini; dots?: Vec[] } = {}): { x: number; y: number; z: number; mini: string } {
    const now = Date.now();
    this.#quiet(now);
    const live = placed(summary, this.#lives, more.relocate);
    this.#lives.set(live.id, { live, seen: now });
    keepLive(this.#sql, live, now);
    if (more.mini) keepMini(this.#sql, live.id, tidyMini(more.mini));
    if (more.dots) {
      const known = this.#dots.get(live.id);
      if (known) known.dots = more.dots;
      else this.#dots.set(live.id, { dots: more.dots, at: 0, asking: null });
    }
    return { x: live.x, y: live.y, z: live.z, mini: miniKeyOf(this.#sql, live.id) };
  }
  ownGone(id: string): void {
    this.#dots.delete(id);
    if (this.#lives.delete(id)) dropLive(this.#sql, id);
  }
  /** Live worlds by name, what they are about or whose they are. Most people first. */
  ownList(q: string): OwnLive[] { return findLives(this.#live(), q); }
  /**
   * Live worlds standing in these cells and a little way round them: the domes a page draws. A viewer who says where
   * they are is sent what is inside the ones they are near: the miniature, unless they hold it, and the people now.
   */
  async lives(range: Partial<CellRange>, at: At | null = null, held: string[] = []): Promise<OwnLiveSeen[]> {
    const worlds = livesIn(this.#live(), cellsOf(range));
    const minis = new Map(worlds.filter(live => bandOf(live, at) === "near").map(live => [live.id, miniOfLive(this.#sql, live.id)]));
    await Promise.all(nearest(worlds, at, NEAR_MOST).map(live => this.#ask(live.id, minis.get(live.id) ?? null)));
    const has = new Set(held);
    return worlds.filter(live => this.#lives.has(live.id)).map(live => {
      const mini = minis.get(live.id) ?? null;
      const known = this.#dots.get(live.id);
      const result = seenLive(live, at, mini, has, known?.dots ?? []);
      if (mini && known?.motion?.key === mini.key) {
        result.motion = known.motion;
        result.now = Date.now();
      }
      return result;
    });
  }
  /** Asks a live world where its people are now. One question at a time for each, and not again within a second. */
  #ask(id: string, mini: OwnMini | null): Promise<void> {
    const known = this.#dots.get(id) ?? { dots: [], at: 0, asking: null };
    this.#dots.set(id, known);
    if (known.asking) return known.asking;
    if (Date.now() - known.at < DOTS_MS) return Promise.resolve();
    const asking = this.env.OWN.getByName(id).preview(mini?.key ?? "", mini?.shapes.flatMap(s => s.id ? [s.id] : []) ?? []).then((sample: { dots: Vec[]; motion: MiniMotion }) => {
      known.dots = sample.dots;
      known.motion = sample.motion;
    }, () => undefined).finally(() => { known.at = Date.now(); known.asking = null; });
    known.asking = asking;
    return asking;
  }
  /** A game's table says how many are at it: the share that opened it shows the count. */
  table(thing: string, share: string, count: number): void { this.#room.seated(share, thing, count); }
  #live(): OwnLive[] {
    this.#quiet(Date.now());
    return [...this.#lives.values()].map((l) => l.live);
  }
  /** A world that has said nothing for a minute is no longer there. */
  #quiet(now: number): void {
    for (const id of staleLives(this.#lives, now)) this.ownGone(id);
  }

  /** What helpers write here (plan/49-world-posts.md). A post stands in the world, so the world is laid out again when one comes or goes. */
  postList(): WorldPost[] { return listPosts(this.#sql); }
  postMine(account: string): WorldPostMine { return minePosts(this.#sql, account); }
  postRead(id: string): WorldPostRead | null { return readPost(this.#sql, id); }
  postFind(q: string, limit: number): WorldPost[] { return findPosts(this.#sql, q, limit); }
  async postPut(who: Account, put: WorldPostPut, id: string): Promise<WorldPostPutResult | Refused> {
    const done = putPost(this.#sql, who, put, new Date(), id);
    if (!("status" in done) && !("to" in put)) await this.touched();
    return done;
  }
  async postDrop(account: string, id: string): Promise<boolean> {
    const went = dropPost(this.#sql, account, id);
    if (went === "post") await this.touched();
    return went !== null;
  }

  /** Something was published, changed or taken down: the world is laid out again shortly. */
  async touched(): Promise<void> { await this.#wake(REBUILD_SOON_MS); }
  async #wake(inMs: number): Promise<void> {
    const at = Date.now() + inMs;
    const set = await this.ctx.storage.getAlarm();
    if (set === null || set > at) await this.ctx.storage.setAlarm(at);
  }
  override async alarm(): Promise<void> { await this.rebuild(); }

  /** Reads every listed thing and lays the world out afresh. One at a time. */
  rebuild(): Promise<Built> {
    this.#building ??= this.#rebuild().finally(() => { this.#building = null; });
    return this.#building;
  }
  async #rebuild(): Promise<Built> {
    const cards: SiteCard[] = [];
    await Promise.all(Array.from({ length: DIRECTORY_SHARDS }, async (_, n) => {
      const shard = this.env.DIRECTORY.getByName(shardName(n));
      for (let after = ""; ;) {
        const slice = await shard.every(after, SLICE);
        cards.push(...slice);
        if (slice.length < SLICE) break;
        after = slice[slice.length - 1]!.id;
      }
    }));
    const opens = opensOf(this.#sql);
    const things: Listed[] = cards.map((c) => ({ ...c, topics: topicsFor(c), opens: opens.get(c.id) ?? 0 }));
    things.push(...listedPosts(this.#sql, opens));
    const graph = topicsAndEdges(things);
    const { pillars, pillarTopics } = pillarsOf(graph.topics, graph.edges);
    const laid = layWorld(pillars, pillarTopics, things, new Date());
    const built = this.ctx.storage.transactionSync(() => {
      keepOpens(this.#sql, new Set(things.map((t) => t.id)), Math.floor(Date.now() / DAY_MS));
      return putLayout(this.#sql, laid, new Date());
    });
    for (const id of this.#sockets.keys()) this.#tell(id, { type: "moved", builtAt: built.builtAt });
    return built;
  }

  thing(id: string): { id: string; title: string; thumb: string } | null {
    const place = placesOf(this.#sql, [id]).get(id);
    return place ? { id, title: place.title, thumb: place.thumb } : null;
  }

  /** The room's socket. The worker has already read who is asking and says so in a header. Nobody: a guest. */
  override async fetch(request: Request): Promise<Response> {
    if (request.headers.get("Upgrade")?.toLowerCase() !== "websocket") return new Response("websocket only", { status: 426 });
    const header = request.headers.get("x-egg-account");
    const account = header ? (JSON.parse(decodeURIComponent(header)) as Account) : null;
    const from = fromOf(request);
    const ticket = request.headers.get(ADMISSION_HEADER) ?? undefined;
    const id = account ? account.id : `g_${randomId(10)}`;
    // A guest names themself in the address, or is named by chance. Not with an account's name.
    let asked = account ? "" : tidy(new URL(request.url).searchParams.get("n"), WORLD_TALK.nameMax);
    if (asked && (await nameTaken(this.env, asked))) asked = "";
    if (ticket && !await this.env.WORLD.getByName(ROOM_DIRECTORY).confirmSeat(ticket)) return new Response("expired", { status: 409 });
    // The same person in a second window: the first is let go, and only then is the new one put in its place.
    const old = this.#sockets.get(id);
    if (!old && this.#sockets.size >= ROOM_LIMIT) return new Response("full", { status: 409 });
    if (!account && !guestMayEnter([...this.#sockets.values()].map((s) => s.deserializeAttachment() as Kept), from, ROOM_LIMIT)) return new Response("full", { status: 409 });
    if (old) { this.#gone(id, old); try { old.close(1012, "superseded"); } catch { /* already closed */ } }
    const [client, server] = Object.values(new WebSocketPair()) as [WebSocket, WebSocket];
    this.ctx.acceptWebSocket(server);
    this.#room.enter(id, account ? account.name : asked, !account);
    const name = this.#room.people.get(id)!.name;
    server.serializeAttachment({ id, name, guest: !account, x: 0, y: 0, z: 0, heading: 0, here: false, from, ticket } satisfies Kept);
    this.#sockets.set(id, server);
    this.#tell(id, { type: "ready", me: account, id, guest: !account, name, room: this.#number });
    return new Response(null, { status: 101, webSocket: client });
  }

  override async webSocketMessage(socket: WebSocket, message: string | ArrayBuffer): Promise<void> {
    if (typeof message !== "string" || message.length > MAX_FRAME) return;
    const kept = socket.deserializeAttachment() as Kept | null;
    if (!kept || this.#sockets.get(kept.id) !== socket) return;
    let m: WorldSend;
    try { m = JSON.parse(message) as WorldSend; } catch { return; }
    if (!m || typeof m !== "object" || typeof m.type !== "string") return;
    // Every kind of message has a pace. Far past it, the socket is closed.
    if (!this.#gate(kept, socket, m.type)) return;
    if (m.type === "opened") { this.#openedBy(kept, tidy(m.thing, 40)); return; }
    if (m.type === "name" && kept.guest) {
      const name = tidy(m.name, WORLD_TALK.nameMax);
      if (name && (await nameTaken(this.env, name))) return this.#tell(kept.id, { type: "refused", what: "name", message: "Taken", name: this.#room.people.get(kept.id)?.name ?? kept.name });
      if (this.#sockets.get(kept.id) !== socket) return;
    }
    this.#room.receive(kept.id, m);
    // A guest's new name is kept at once, so a woken room still knows it.
    if (m.type === "name") { const me = this.#room.people.get(kept.id); if (me && me.name !== kept.name) socket.serializeAttachment({ ...kept, name: me.name } satisfies Kept); return; }
    if (m.type !== "here") return;
    // Now and then a person's place is written to their socket, so a woken room knows where they were.
    const now = Date.now();
    if (now - (this.#saved.get(kept.id) ?? 0) < SAVE_MS) return;
    this.#saved.set(kept.id, now);
    const me = this.#room.people.get(kept.id);
    if (me) socket.serializeAttachment({ ...kept, name: me.name, x: me.x, y: me.y, z: me.z, heading: me.heading, look: me.look, here: true } satisfies Kept);
  }

  /** A thing is counted once a day for each address that opens it. It moves the thing up the next time the world is laid out. */
  #openedBy(kept: Kept, thing: string): void {
    const seen = this.#opened.get(kept.id) ?? new Set<string>();
    if (!thing || seen.has(thing) || seen.size >= 40) return;
    seen.add(thing);
    this.#opened.set(kept.id, seen);
    const actor = kept.from ?? kept.id;
    this.ctx.waitUntil(this.#number === 1 ? this.recordOpen(thing, actor) : this.env.WORLD.getByName("public").recordOpen(thing, actor));
  }

  async recordOpen(thing: string, actor: string): Promise<void> {
    if (this.thing(thing) && openOnce(this.#sql, thing, actor, Math.floor(Date.now() / DAY_MS))) await this.#wake(REBUILD_LATER_MS);
  }

  /** Whether this message is passed on. One that kept sending far too fast is let go. */
  #gate(kept: Kept, socket: WebSocket, kind: string): boolean {
    const verdict = this.#gates.pass(kept.id, kind, Date.now());
    if (verdict === "close") { this.#gone(kept.id, socket); try { socket.close(1008, "too fast"); } catch { /* already closed */ } }
    return verdict === "ok";
  }

  override webSocketClose(socket: WebSocket, code: number): void {
    const kept = socket.deserializeAttachment() as Kept | null;
    if (kept) this.#gone(kept.id, socket);
    try { socket.close(code === 1005 || code === 1006 ? 1000 : code); } catch { /* already closed */ }
  }
  override webSocketError(socket: WebSocket): void { this.webSocketClose(socket, 1011); }

  /** Only the socket that is this person now takes them out of the room: an old window closing late does not remove the new one. */
  #gone(id: string, socket: WebSocket): void {
    if (this.#sockets.get(id) !== socket) return;
    this.#sockets.delete(id);
    this.#saved.delete(id);
    this.#opened.delete(id);
    this.#gates.forget(id);
    this.#room.leave(id);
    const ticket = (socket.deserializeAttachment() as Kept | null)?.ticket;
    if (ticket) this.ctx.waitUntil(this.env.WORLD.getByName(ROOM_DIRECTORY).releaseSeat(ticket));
  }

  #tell(to: string, message: WorldTell): void {
    try { this.#sockets.get(to)?.send(JSON.stringify(message)); } catch { /* left */ }
  }
}
