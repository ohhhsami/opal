// One world of someone's own (plan/36-own-worlds.md): what it is, its scenes, the room its visitors share and the
// small state they agree on. Sockets hibernate. The room is in memory and is made again from what each socket
// remembers of its person; the state is in SQLite, so it is there when the object wakes.
import { DurableObject } from "cloudflare:workers";
import type { Account } from "@egg/schema";
import { OWN_LIMITS, OWN_MINI, type MiniMotion, type MemberChange, type WorldEntry, type OwnLive, type OwnRole, type OwnScene, type OwnSeen, type OwnSend, type OwnTell, type OwnWorld as OwnWorldT, type SceneProblem, type Vec } from "@egg/schema/own-world";
import { tidy, WORLD_TALK, type WorldSend, type WorldTell } from "@egg/schema/world";
import { randomId } from "../network/token.ts";
import type { Sql } from "../store/sql.ts";
import { fromOf as addressOf, Gates, guestMayEnter, nameTaken, WORLD_RATES } from "../world/guard.ts";
import { Room } from "../world/room.ts";
import { moveOf } from "@egg/schema/platform-motion";
import { changeMember, entry } from "./admission.ts";
import { dotsOf, miniKey, miniOf } from "./mini.ts";
import { normaliseScene, sceneBytes } from "./normalise.ts";
import { leaving, mayDrop, mayPut, mayReset, newBudget, orphans, resetKeys, roleIn, spend, type Budget, type Held } from "./state.ts";
import { getScene, getWorld, makeWorld, migrateOwn, noteOf, patchWorld, removeScene, setNote, stateAll, stateDrop, statePut, wipeOwn, writeScene, type NewWorld, type OwnPatch } from "./store.ts";

type Kept = { id: string; name: string; guest: boolean; x: number; y: number; z: number; heading: number; here: boolean; from?: string };
type From = { x: number; y: number; z: number };
/** What a change came to: done, or why not, as the router says it. `version` is there when a save was made from an older one. */
export type Did<T> = { ok: true; value: T } | { ok: false; status: number; error: string; version?: number };
/** A scene as it was kept and what was wrong with it. `refused`: a rule was not understood, and nothing was kept. */
export type Written = { scene: OwnScene; version: number; problems: SceneProblem[]; refused: boolean };

const MAX_PEOPLE = 100;
const MAX_FRAME = 96 * 1024;
const SAVE_MS = 3000;
/** While anyone is inside, the world says so to the shared world this often, and clears up after windows that died. */
const BEAT_MS = 20_000;
/** A start scene that was written is shown in the dome this soon after: saves come every two seconds while someone builds. */
const REDRAW_MS = 1500;
const lost = { ok: false, status: 404, error: "Nothing here" } as const;

/** Where in the shared world a visitor came from, said in the socket's address. With nothing said: above the middle. */
function fromOf(address: string): From {
  const asked = new URL(address).searchParams;
  const n = (key: string, fallback: number): number => { const v = Number(asked.get(key) ?? NaN); return Number.isFinite(v) ? Math.max(-1e6, Math.min(1e6, v)) : fallback; };
  return { x: n("x", 0), y: n("y", 20), z: n("z", 0) };
}

export class OwnWorld extends DurableObject<Env> {
  #sql: Sql;
  #room: Room;
  #sockets = new Map<string, WebSocket>();
  #saved = new Map<string, number>();
  #budgets = new Map<string, Budget>();
  #gates = new Gates(WORLD_RATES);
  #state: Map<string, Held>;
  #reports: Promise<void> = Promise.resolve();
  /** The miniature the shared world last said it holds of this one. */
  #miniHeld = "";

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.#sql = { exec: (query, ...params) => ctx.storage.sql.exec(query, ...(params as SqlStorageValue[])).toArray() as never[] };
    migrateOwn(this.#sql);
    this.#state = stateAll(this.#sql);
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair("ping", "pong"));
    this.#room = this.#newRoom();
    // Woken with people still connected: they are put back where they were. What they were sharing is gone, and they are told.
    for (const socket of ctx.getWebSockets()) {
      const kept = socket.deserializeAttachment() as Kept | null;
      if (!kept) continue;
      this.#sockets.set(kept.id, socket);
      this.#room.enter(kept.id, kept.name, kept.guest);
      if (kept.here) this.#room.receive(kept.id, { type: "here", x: kept.x, y: kept.y, z: kept.z, heading: kept.heading, moving: false });
    }
    for (const id of this.#sockets.keys()) this.#tell(id, { type: "shares", shares: [] });
  }

  /** A game table carries the room it must report its seats to. */
  #newRoom(): Room {
    return new Room({
      tell: (to, message) => this.#tell(to, message), now: () => Date.now(),
      id: kind => kind === "game" ? `w_${getWorld(this.#sql)!.id}_${randomId(10)}` : randomId(10),
      thing: async id => /^[a-z2-7]{16}$/.test(id) ? this.env.SITE.getByName(id).sharedGame() : null,
    });
  }
  table(thing: string, share: string, count: number): void { this.#room.seated(share, thing, count); }
  #now(): string { return new Date().toISOString(); }

  make(input: NewWorld): OwnWorldT { return makeWorld(this.#sql, input, this.#now()); }

  entry(me: Account | null): WorldEntry | null {
    const world = getWorld(this.#sql);
    return world ? entry(world, me, this.#waiting()) : null;
  }

  #waiting(): string[] { return noteOf<string[]>(this.#sql, "waiting") ?? []; }

  requestEntry(me: Account, cancel: boolean): Did<WorldEntry> {
    const world = getWorld(this.#sql);
    if (!world) return lost;
    const waiting = this.#waiting();
    const status = entry(world, me, waiting);
    if (cancel) {
      if (status !== "waiting") return { ok: true, value: status };
      setNote(this.#sql, "waiting", waiting.filter(name => name !== me.name));
      this.#tell(world.owner.id, { type: "own:changed", scene: null, version: 0 });
      return { ok: true, value: "ask" };
    }
    if (status !== "ask") return { ok: true, value: status };
    if (waiting.length >= 100) return { ok: false, status: 429, error: "Waiting room full" };
    setNote(this.#sql, "waiting", [...waiting, me.name]);
    this.#tell(world.owner.id, { type: "own:changed", scene: null, version: 0 });
    return { ok: true, value: "waiting" };
  }

  seen(me: Account | null): OwnSeen | null {
    const world = getWorld(this.#sql);
    if (!world || entry(world, me) !== "enter") return null;
    const role = roleIn(world, me);
    if (role !== "owner") { delete world.players; world.editors = []; }
    return { world, role, me, ...(role === "owner" && { waiting: this.#waiting() }), stands: noteOf<From>(this.#sql, "stands") };
  }
  /** Where the people inside are now: a dot each in the dome. Asked by the shared world for whoever stands near it. */
  places(): Vec[] { return dotsOf(this.#room.people.values()); }

  #visibleScene(world: OwnWorldT) {
    const active = this.#state.get("scene")?.value as { id?: unknown; at?: unknown } | null;
    const running = typeof active?.at === "number" && world.scenes.find(s => s.id === active.id);
    return running || world.scenes.find(s => s.id === world.start)!;
  }

  /** Only the transforms of shapes in the published miniature travel outside. */
  preview(key: string, shapes: string[]): { dots: Vec[]; motion: MiniMotion } {
    const motion: MiniMotion = { key, platforms: [] };
    const world = getWorld(this.#sql);
    if (world?.visibility !== "public") return { dots: [], motion };
    const scene = this.#visibleScene(world);
    if (key === miniKey(world.id, scene.id, scene.version)) {
      for (const id of shapes.slice(0, OWN_MINI.shapes)) {
        const move = moveOf(this.#state.get(`move:${id}`)?.value);
        if (move) motion.platforms.push({ id, move });
      }
    }
    return { dots: this.places(), motion };
  }

  async patch(me: Account, patch: OwnPatch & { member?: MemberChange }): Promise<Did<OwnWorldT>> {
    const world = getWorld(this.#sql);
    if (!world) return lost;
    if (roleIn(world, me) !== "owner") return { ok: false, status: 403, error: "Not yours" };
    if (patch.member) {
      if (patch.member.name === world.owner.name) return { ok: false, status: 400, error: "World owner" };
      const roster = changeMember(world, patch.member);
      if (!roster) return { ok: false, status: 400, error: "Member limit reached" };
      Object.assign(patch, roster);
    }
    const done = patchWorld(this.#sql, patch, this.#now());
    if (!done.ok) return done.why === "gone" ? lost : { ok: false, status: 400, error: "No such scene" };
    if (patch.member || patch.editors || patch.approval !== undefined || patch.visibility) {
      const waiting = this.#waiting().filter(name => name !== patch.member?.name && entry(done.world, { id: "", name }) === "ask");
      setNote(this.#sql, "waiting", waiting);
      for (const [id, socket] of this.#sockets) {
        const person = socket.deserializeAttachment() as Kept;
        if (entry(done.world, person.guest ? null : person) === "enter") continue;
        this.#gone(id, socket);
        socket.close(4003, "Approval required");
      }
    }
    if (patch.placement || patch.visibility === "private") setNote(this.#sql, "placeAgain", patch.placement ?? null);
    this.#all({ type: "own:changed", scene: null, version: 0 });
    // Its name, or whether it is found at all, may have changed.
    await this.#report();
    return { ok: true, value: done.world };
  }

  async destroy(me: Account): Promise<Did<{ owner: string }>> {
    const world = getWorld(this.#sql);
    if (!world) return lost;
    if (world.owner.id !== me.id) return { ok: false, status: 403, error: "Not yours" };
    const listed = noteOf(this.#sql, "listed");
    this.#sockets.clear();
    this.#saved.clear();
    this.#budgets.clear();
    this.#state.clear();
    this.#room = this.#newRoom();
    for (const socket of this.ctx.getWebSockets()) { try { socket.close(4004, "gone"); } catch { /* already closed */ } }
    wipeOwn(this.#sql);
    await this.ctx.storage.deleteAlarm();
    // After anything already on its way to the shared world, so the last word there is that it is gone.
    if (listed) {
      this.#reports = this.#reports.then(() => this.env.WORLD.getByName("public").ownGone(world.id)).catch(() => { /* It goes quiet there within a minute. */ });
      await this.#reports;
    }
    return { ok: true, value: { owner: world.owner.id } };
  }

  scene(id: string, me: Account | null): { scene: OwnScene; version: number } | null {
    const world = getWorld(this.#sql);
    if (!world || entry(world, me) !== "enter") return null;
    const ref = world.scenes.find((s) => s.id === id);
    const scene = ref ? getScene(this.#sql, id) : null;
    return ref && scene ? { scene, version: ref.version } : null;
  }

  /** Saves a scene whole, as the world keeps it. A new id makes a scene. Everyone inside is told and reads it again. */
  putScene(me: Account, id: string, body: { scene: unknown; name?: unknown; base?: unknown; existing?: boolean }): Did<Written> {
    const world = getWorld(this.#sql);
    if (!world) return lost;
    if (roleIn(world, me) === "visit") return { ok: false, status: 403, error: "Not yours to build" };
    const { scene, problems, refused } = normaliseScene(body.scene);
    const was = world.scenes.find((s) => s.id === id);
    if (body.existing && !was) return lost;
    // A rule that is not understood: nothing is kept, and whoever wrote it is told every problem so they write it again.
    if (refused) return { ok: true, value: { scene, version: was?.version ?? 0, problems, refused: true } };
    if (sceneBytes(scene) > OWN_LIMITS.scene) return { ok: false, status: 413, error: "That scene is too large" };
    const wrote = writeScene(this.#sql, id, scene, body.name, body.base, this.#now());
    if (!wrote.ok) {
      if (wrote.why === "gone") return lost;
      if (wrote.why === "conflict") return { ok: false, status: 409, error: "It was saved by someone else since. Read it again", version: wrote.version };
      return { ok: false, status: 400, error: `${OWN_LIMITS.scenes} scenes at most` };
    }
    this.#all({ type: "own:changed", scene: id, version: wrote.version });
    // What the dome shows is the start scene: the next beat comes early, and carries it.
    if (id === this.#visibleScene(wrote.world).id && noteOf(this.#sql, "listed")) this.ctx.waitUntil(this.ctx.storage.setAlarm(Date.now() + REDRAW_MS));
    // A new scene, or a new name for one, is a change to the world's own list of scenes.
    if (was?.name !== wrote.world.scenes.find((s) => s.id === id)?.name) this.#all({ type: "own:changed", scene: null, version: 0 });
    return { ok: true, value: { scene, version: wrote.version, problems, refused: false } };
  }

  removeScene(me: Account, id: string): Did<OwnWorldT> {
    const world = getWorld(this.#sql);
    if (!world) return lost;
    if (roleIn(world, me) === "visit") return { ok: false, status: 403, error: "Not yours to build" };
    const done = removeScene(this.#sql, id, this.#now());
    if (!done.ok) return done.why === "gone" ? lost : { ok: false, status: 400, error: "A world keeps its last scene" };
    this.#all({ type: "own:changed", scene: null, version: 0 });
    this.ctx.waitUntil(this.#report());
    return { ok: true, value: done.world };
  }

  /** The room's socket. The worker has already read who is asking and says so in a header. Nobody: a guest, who watches. */
  override async fetch(request: Request): Promise<Response> {
    const world = getWorld(this.#sql);
    if (!world) return new Response("gone", { status: 404 });
    if (request.headers.get("Upgrade")?.toLowerCase() !== "websocket") return new Response("websocket only", { status: 426 });
    if (this.#sockets.size >= MAX_PEOPLE) return new Response("full", { status: 503 });
    const header = request.headers.get("x-egg-account");
    const account = header ? (JSON.parse(decodeURIComponent(header)) as Account) : null;
    if (entry(world, account) !== "enter") return new Response("Approval required", { status: 403 });
    const from = addressOf(request);
    // One address brings a few guests, and guests leave room for people who signed in.
    if (!account && !guestMayEnter([...this.#sockets.values()].map((s) => s.deserializeAttachment() as Kept), from, MAX_PEOPLE)) return new Response("full", { status: 503 });
    const id = account ? account.id : `g_${randomId(10)}`;
    // A guest names themself in the address, or is named by chance. Not with an account's name.
    let asked = account ? "" : tidy(new URL(request.url).searchParams.get("n"), WORLD_TALK.nameMax);
    if (asked && (await nameTaken(this.env, asked))) asked = "";
    const first = !!account && this.#signedIn() === 0;
    // The same person in a second window: the first is let go, and only then is the new one put in its place.
    const old = this.#sockets.get(id);
    if (old) { this.#gone(id, old, true); try { old.close(1012, "superseded"); } catch { /* already closed */ } }
    const [client, server] = Object.values(new WebSocketPair()) as [WebSocket, WebSocket];
    this.ctx.acceptWebSocket(server);
    this.#room.enter(id, account ? account.name : asked, !account);
    const name = this.#room.people.get(id)!.name;
    server.serializeAttachment({ id, name, guest: !account, x: 0, y: 0, z: 0, heading: 0, here: false, from } satisfies Kept);
    this.#sockets.set(id, server);
    this.#tell(id, { type: "ready", me: account, id, guest: !account, name });
    this.#tell(id, { type: "own:state", state: Object.fromEntries([...this.#state].map(([key, held]) => [key, held.value])), now: Date.now(), role: roleIn(world, account) });
    if ((await this.ctx.storage.getAlarm()) === null) await this.ctx.storage.setAlarm(Date.now() + BEAT_MS);
    // The first one in: where they came from is where this world stands in the shared one, for as long as anyone is here.
    if (first) setNote(this.#sql, "from", fromOf(request.url));
    // The dome says how many are inside: it hears of each one who comes.
    if (account) this.ctx.waitUntil(this.#report());
    return new Response(null, { status: 101, webSocket: client });
  }

  override async webSocketMessage(socket: WebSocket, message: string | ArrayBuffer): Promise<void> {
    if (typeof message !== "string" || message.length > MAX_FRAME) return;
    const kept = socket.deserializeAttachment() as Kept | null;
    if (!kept || this.#sockets.get(kept.id) !== socket) return;
    let m: WorldSend | OwnSend;
    try { m = JSON.parse(message) as WorldSend | OwnSend; } catch { return; }
    if (!m || typeof m !== "object" || typeof m.type !== "string") return;
    // Every kind of message has a pace. Far past it, the socket is closed.
    const pace = this.#gates.pass(kept.id, m.type, Date.now());
    if (pace === "close") { this.#gone(kept.id, socket); try { socket.close(1008, "too fast"); } catch { /* already closed */ } }
    if (pace !== "ok") return;
    if (m.type === "name" && kept.guest) {
      const name = tidy(m.name, WORLD_TALK.nameMax);
      if (name && (await nameTaken(this.env, name))) return this.#tell(kept.id, { type: "refused", what: "name", message: "Taken", name: this.#room.people.get(kept.id)?.name ?? kept.name });
      if (this.#sockets.get(kept.id) !== socket) return;
    }
    switch (m.type) {
      case "own:put": return this.#put(kept, m.key, m.value);
      case "own:drop": return this.#drop(kept, m.key);
      case "own:reset": return this.#reset(kept);
      // Nothing stands here to be opened: that is counted in the shared world.
      case "opened": return;
    }
    const pending = this.#room.receive(kept.id, m);
    if (pending) this.ctx.waitUntil(pending);
    // A guest's new name is kept at once, so a woken room still knows it.
    if (m.type === "name") { const me = this.#room.people.get(kept.id); if (me && me.name !== kept.name) socket.serializeAttachment({ ...kept, name: me.name } satisfies Kept); return; }
    if (m.type !== "here") return;
    // Now and then a person's place is written to their socket, so a woken room knows where they were.
    const now = Date.now();
    if (now - (this.#saved.get(kept.id) ?? 0) < SAVE_MS) return;
    this.#saved.set(kept.id, now);
    const me = this.#room.people.get(kept.id);
    if (me) socket.serializeAttachment({ ...kept, name: me.name, x: me.x, y: me.y, z: me.z, heading: me.heading, here: true } satisfies Kept);
  }

  #role(kept: Kept): OwnRole {
    const world = getWorld(this.#sql);
    return world ? roleIn(world, kept.guest ? null : { id: kept.id, name: kept.name }) : "visit";
  }
  #mayAct(id: string): boolean {
    const now = Date.now();
    const budget = this.#budgets.get(id) ?? newBudget(now);
    this.#budgets.set(id, budget);
    return spend(budget, now);
  }

  /** Sets a key for everyone. Refused, or nothing new: only the one who asked is told, and told what the key holds. */
  #put(kept: Kept, key: unknown, value: unknown): void {
    if (typeof key !== "string" || key.length > 120) return;
    const verdict = this.#mayAct(kept.id) ? mayPut(key, value, { id: kept.id, guest: kept.guest }, this.#role(kept), this.#state) : { ok: false as const };
    if (!verdict.ok) return this.#truth(kept.id, key);
    const was = this.#state.get(key);
    if (was && JSON.stringify(was.value) === JSON.stringify(verdict.value)) return this.#truth(kept.id, key);
    if (!statePut(this.#sql, key, verdict.value, kept.id)) return this.#truth(kept.id, key);
    this.#state.set(key, { value: verdict.value, by: kept.id });
    this.#all({ type: "own:set", key, value: verdict.value, by: kept.id });
    if (key === "scene") this.#sceneChanged();
    for (const other of verdict.drop) this.#forget(other);
  }
  #drop(kept: Kept, key: unknown): void {
    if (typeof key !== "string" || key.length > 120) return;
    if (this.#mayAct(kept.id) && mayDrop(key, { id: kept.id, guest: kept.guest }, this.#role(kept), this.#state)) this.#forget(key);
    else this.#truth(kept.id, key);
  }
  #reset(kept: Kept): void {
    if (!mayReset(this.#role(kept))) return;
    for (const key of resetKeys(this.#state)) this.#forget(key);
  }
  #forget(key: string): void {
    if (!this.#state.delete(key)) return;
    stateDrop(this.#sql, key);
    this.#all({ type: "own:gone", key });
    if (key === "scene") this.#sceneChanged();
  }
  #sceneChanged(): void {
    if (noteOf(this.#sql, "listed")) this.ctx.waitUntil(this.ctx.storage.setAlarm(Date.now() + REDRAW_MS));
  }
  #truth(to: string, key: string): void {
    const held = this.#state.get(key);
    this.#tell(to, held ? { type: "own:set", key, value: held.value, by: held.by } : { type: "own:gone", key });
  }

  override webSocketClose(socket: WebSocket, code: number): void {
    const kept = socket.deserializeAttachment() as Kept | null;
    if (kept) this.#gone(kept.id, socket);
    try { socket.close(code === 1005 || code === 1006 ? 1000 : code); } catch { /* already closed */ }
  }
  override webSocketError(socket: WebSocket): void { this.webSocketClose(socket, 1011); }

  /**
   * Only the socket that is this person now takes them out: an old window closing late does not remove the new one.
   * The body they were in is free again. `replaced`: they are coming straight back in another window, so the world
   * is not said to have emptied.
   */
  #gone(id: string, socket: WebSocket, replaced = false): void {
    if (this.#sockets.get(id) !== socket) return;
    const before = this.#signedIn();
    this.#sockets.delete(id);
    this.#saved.delete(id);
    this.#budgets.delete(id);
    this.#gates.forget(id);
    this.#room.leave(id);
    for (const key of leaving(id, this.#state)) this.#forget(key);
    if (replaced || before === this.#signedIn()) return;
    if (this.#signedIn() === 0) setNote(this.#sql, "from", null);
    this.ctx.waitUntil(this.#report());
  }

  /** Guests watch: they do not make a world count as having people in it. */
  #signedIn(): number {
    return [...this.#room.people.values()].filter((p) => !p.guest).length;
  }

  /**
   * Tells the shared world that this one has people in it, or that it no longer does. Only a public world is told of.
   * One at a time and in order, each saying how things are when its turn comes: someone who comes and goes at once
   * does not leave the world shown as live.
   */
  #report(): Promise<void> {
    this.#reports = this.#reports.then(() => this.#say());
    return this.#reports;
  }
  async #say(): Promise<void> {
    const world = getWorld(this.#sql);
    if (!world) return;
    const people = this.#signedIn();
    const shared = this.env.WORLD.getByName("public");
    try {
      if (world.visibility === "public" && people > 0) {
        const from = world.placement ?? noteOf<From>(this.#sql, "from") ?? { x: 0, y: 20, z: 0 };
        if (!noteOf(this.#sql, "listed")) setNote(this.#sql, "listed", true);
        const summary: OwnLive = { id: world.id, name: world.name, about: world.about, owner: world.owner.name, kind: world.kind, width: world.width, length: world.length, height: world.height, people, ...from };
        // The miniature goes along when the shared world does not hold the one of the start scene as it is now.
        const visible = this.#visibleScene(world);
        const key = miniKey(world.id, visible.id, visible.version);
        const pending = noteOf<From>(this.#sql, "placeAgain");
        const scene = this.#miniHeld === key ? null : getScene(this.#sql, visible.id);
        let said = await shared.ownLive(summary, { relocate: !!pending, dots: this.places(), ...(scene ? { mini: miniOf(key, scene) } : {}) });
        if (said.mini !== key && !scene) {
          const again = getScene(this.#sql, visible.id);
          if (again) said = await shared.ownLive(summary, { mini: miniOf(key, again) });
        }
        if (pending && JSON.stringify(pending) === JSON.stringify(noteOf(this.#sql, "placeAgain"))) setNote(this.#sql, "placeAgain", null);
        this.#miniHeld = said.mini;
        const stands = noteOf<From>(this.#sql, "stands");
        if (!stands || stands.x !== said.x || stands.y !== said.y || stands.z !== said.z) setNote(this.#sql, "stands", { x: said.x, y: said.y, z: said.z });
      } else if (noteOf(this.#sql, "listed")) {
        await shared.ownGone(world.id);
        this.#miniHeld = "";
        setNote(this.#sql, "listed", null);
        setNote(this.#sql, "stands", null);
      }
    } catch { /* The shared world hears at the next beat, and forgets a world that goes quiet. */ }
  }

  /** The beat: bodies left by windows that died are freed, and the shared world hears that this one is still live. */
  override async alarm(): Promise<void> {
    for (const key of orphans(this.#state, new Set(this.#sockets.keys()))) this.#forget(key);
    await this.#report();
    if (this.#sockets.size) await this.ctx.storage.setAlarm(Date.now() + BEAT_MS);
  }

  #tell(to: string, message: WorldTell | OwnTell): void {
    try { this.#sockets.get(to)?.send(JSON.stringify(message)); } catch { /* left */ }
  }
  #all(message: OwnTell): void {
    const text = JSON.stringify(message);
    for (const socket of this.#sockets.values()) { try { socket.send(text); } catch { /* left */ } }
  }
}
