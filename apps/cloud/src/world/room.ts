// The room everyone in a world is in: who is where, what they say, and what they carry above their heads.
// It knows nothing of sockets or storage: the object hands it people and a way to tell them things, so it is tested as it is.
import { creatureOf, GUEST_REACTIONS, guestName, reactionOf, slotOf, tidy, WORLD_TALK, type Person, type Share, type ShareBrief, type ShareKind, type WorldSend, type WorldTell } from "@egg/schema/world";
import { far2, nearest, newPace, said, tooFast, type Pace } from "./talk.ts";
import { person, Presence } from "./presence.ts";

export type Member = Omit<Person, "guest"> & { guest: boolean; here: boolean; pace: Pace; farAt: number };
type Held = Share & { audience: Set<string> };
type Ask = { anchor: string; host: string; who: string; kind: ShareKind };
export type ThingBrief = { id: string; title: string; thumb: string };
export type RoomDeps = { tell: (to: string, message: WorldTell) => void; now: () => number; id: (kind: ShareKind) => string; thing?: (id: string) => ThingBrief | null | Promise<ThingBrief | null>; nearby?: boolean };

const key = (host: string, who: string): string => `${host}:${who}`;
const brief = (s: Share): ShareBrief => ({ id: s.id, host: s.host, hostName: s.hostName, kind: s.kind, title: s.title, viewers: s.viewers, max: s.max });
const DEFAULT_TITLE: Record<ShareKind, string> = { screen: "Screen", camera: "Video", audio: "Voice", voice: "", game: "Game" };

export class Room {
  readonly people = new Map<string, Member>();
  readonly shares = new Map<string, Held>();
  private readonly pendingGames = new Map<string, symbol>();
  private readonly asks = new Map<string, Ask>();
  private readonly yeses = new Map<string, { kind: ShareKind; until: number }>();
  private readonly deps: RoomDeps;
  private readonly presence?: Presence;
  constructor(deps: RoomDeps) {
    this.deps = deps;
    if (deps.nearby) this.presence = new Presence(this.people, deps.tell);
  }

  /** A guest with no name of their own gets one by chance. */
  enter(id: string, name: string, guest: boolean): void {
    this.people.set(id, { id, name: tidy(name, WORLD_TALK.nameMax) || (guest ? guestName() : "visitor"), guest, x: 0, y: 0, z: 0, heading: 0, moving: false, look: "", here: false, pace: newPace(), farAt: 0 });
  }

  restore(saved: Pick<Member, "id" | "name" | "guest" | "x" | "y" | "z" | "heading" | "here"> & { look?: string }): void {
    const { id, name, guest, x, y, z, heading, here, look = "" } = saved;
    this.enter(id, name, guest);
    Object.assign(this.people.get(id)!, { x, y, z, heading, here, look });
  }

  resync(): void {
    this.presence?.reset(this.deps.now());
    this.count();
  }

  private count(): void {
    if (this.presence) this.all({ type: "room:count", people: [...this.people.values()].filter((p) => p.here).length });
  }

  leave(id: string): void {
    const me = this.people.get(id);
    if (!me) return;
    this.people.delete(id);
    this.pendingGames.delete(id);
    for (const share of [...this.shares.values()]) if (share.host === id) this.end(share);
    for (const [k, ask] of this.asks) {
      if (ask.who !== id) continue;
      this.asks.delete(k);
      this.deps.tell(ask.host, { type: "join:cancelled", anchor: ask.anchor, who: id });
    }
    if (me.here) {
      if (this.presence) { this.presence.leave(id, this.deps.now()); this.count(); }
      else this.all({ type: "gone", id });
    }
    this.settle();
  }

  receive(id: string, m: WorldSend): void | Promise<void> {
    const me = this.people.get(id);
    if (!me) return;
    switch (m.type) {
      case "here": return this.moved(me, m);
      case "say": return this.say(me, m.text, m.to);
      case "name": return this.rename(me, m.name);
      case "share:start": return this.start(me, m.kind, m);
      case "share:title": { const s = this.shares.get(m.id); if (s && s.host === id && s.role === "origin") { s.title = tidy(m.title, WORLD_TALK.titleMax) || DEFAULT_TITLE[s.kind]; this.show(s); } return; }
      case "share:stop": { this.pendingGames.delete(id); const s = m.id ? this.shares.get(m.id) : [...this.shares.values()].find((x) => x.host === id && x.kind !== "voice"); if (s && s.host === id) { this.end(s); this.settle(); } return; }
      case "voice:start": return this.start(me, "voice", { video: false, audio: true });
      case "voice:stop": { const s = [...this.shares.values()].find((x) => x.host === id && x.kind === "voice"); if (s) { this.end(s); this.settle(); } return; }
      case "join:ask": return this.ask(me, m.kind, m.anchor);
      case "join:cancel": return this.cancel(me, m.anchor);
      case "join:decide": return this.decide(me, m.anchor, m.who, m.yes);
      case "join:kick": return this.kick(me, m.share);
      case "rtc": return this.pass(me, m.to, m.share, m.data);
      default: return;
    }
  }

  private all(message: WorldTell, but?: string): void {
    for (const one of this.people.values()) if (one.here && one.id !== but) this.deps.tell(one.id, message);
  }
  /** A guest's own name, told to everyone at once. A blank one keeps the old. */
  private rename(me: Member, raw: unknown): void {
    if (!me.guest) return;
    const name = tidy(raw, WORLD_TALK.nameMax);
    if (!name || name === me.name || tooFast(me.pace, name, this.deps.now())) return;
    me.name = name;
    if (!me.here) return;
    const message = { type: "person", person: person(me) } as const;
    for (const viewer of this.people.values()) if (viewer.here && viewer !== me && (!this.presence || this.presence.sees(viewer.id, me.id))) this.deps.tell(viewer.id, message);
  }

  private moved(me: Member, m: Extract<WorldSend, { type: "here" }>): void {
    if (m.look !== undefined) me.look = creatureOf(m.look);
    const n = (v: unknown): number => (typeof v === "number" && Number.isFinite(v) ? Math.max(-1e6, Math.min(1e6, v)) : 0);
    // Whoever is rooted by what they share stays where they are, whatever their page says.
    const rooted = [...this.shares.values()].some((s) => s.host === me.id && s.role === "origin");
    if (!rooted || !me.here) { me.x = n(m.x); me.y = n(m.y); me.z = n(m.z); }
    me.heading = n(m.heading);
    me.moving = m.moving === true;
    const first = !me.here;
    me.here = true;
    if (first) {
      if (!this.presence) this.deps.tell(me.id, { type: "people", people: [...this.people.values()].filter((p) => p.here && p.id !== me.id).map(person) });
      this.deps.tell(me.id, { type: "shares", shares: [...this.shares.values()].map(({ audience: _a, ...s }) => s) });
    }
    const now = this.deps.now();
    if (this.presence) {
      this.presence.focus(me.id, m.chat, m.follow);
      this.presence.change(me, now, first);
      if (first) this.count();
      if (this.shares.size) {
        this.settle();
        for (const share of this.shares.values()) if (share.kind === "voice" && share.host === me.id) {
          share.position = { x: me.x, y: me.y, z: me.z };
          for (const viewer of share.audience) if (!this.presence.sees(viewer, me.id)) this.deps.tell(viewer, { type: "share:position", id: share.id, position: share.position });
        }
      }
      return;
    }
    // Those near hear of every move. Those far hear of it now and then: they see only a dot.
    const far = first || now - me.farAt >= WORLD_TALK.farMs;
    if (far) me.farAt = now;
    const reach = WORLD_TALK.nearRadius ** 2;
    const message: WorldTell = { type: "person", person: person(me) };
    for (const one of this.people.values()) if (one.here && one.id !== me.id && (far || far2(me, one) <= reach)) this.deps.tell(one.id, message);
    if (this.shares.size) this.settle();
  }

  private say(me: Member, raw: string, to?: string): void {
    if (!me.here) return;
    const text = said(raw);
    // A guest is seen and hears, and may cheer: the glad reactions and nothing else.
    if (me.guest) { const reaction = reactionOf(text); if (!reaction || !GUEST_REACTIONS.includes(reaction)) return this.deps.tell(me.id, { type: "refused", what: "say", message: "Sign in to talk" }); }
    if (!text) return;
    const now = this.deps.now();
    // To one person: both signed in, and near enough to have read it aloud. Nobody else is told anything.
    const one = typeof to === "string" ? this.people.get(to) : undefined;
    if (to !== undefined) {
      const no = me.guest ? "Sign in to talk" : !one?.here || one.id === me.id ? "Not here" : one.guest ? "Not signed in" : far2(me, one) > WORLD_TALK.sayRadius ** 2 ? "Too far" : null;
      if (no) return this.deps.tell(me.id, { type: "refused", what: "say", message: no });
    }
    const why = tooFast(me.pace, text, now);
    if (why) return this.deps.tell(me.id, { type: "refused", what: "say", message: why });
    if (one) {
      const line: WorldTell = { type: "said", who: me.id, text, full: true, until: now + WORLD_TALK.saySeconds * 1000, to: one.id };
      this.presence?.spoken(one, me.id, now);
      this.deps.tell(me.id, line);
      return this.deps.tell(one.id, line);
    }
    const others = [...this.people.values()].filter((p) => p.here && p.id !== me.id && (!this.presence || this.presence.sees(p.id, me.id)));
    const reads = new Set(nearest(me, others, WORLD_TALK.sayRadius, WORLD_TALK.most).map((p) => p.id));
    const until = now + WORLD_TALK.saySeconds * 1000;
    this.deps.tell(me.id, { type: "said", who: me.id, text, full: true, until });
    for (const one of others) this.deps.tell(one.id, { type: "said", who: me.id, text: reads.has(one.id) ? text : "", full: reads.has(one.id), until });
  }

  /** The rooted share this person would be inside: one they name, else the nearest of someone else's within its circle. */
  private originNear(me: Member, named?: string): Held | null {
    const origins = [...this.shares.values()].filter((s) => s.role === "origin" && s.host !== me.id);
    const reach = WORLD_TALK.shareRadius ** 2;
    const inside = (s: Held): boolean => { const host = this.people.get(s.host); return !!host && far2(me, host) <= reach; };
    const wanted = named ? this.shares.get(named) : undefined;
    const origin = wanted ? (wanted.role === "origin" ? wanted : wanted.anchor ? this.shares.get(wanted.anchor) : undefined) : undefined;
    if (origin && origin.host !== me.id && inside(origin)) return origin;
    return origins.filter(inside).sort((a, b) => far2(me, this.people.get(a.host)!) - far2(me, this.people.get(b.host)!) || a.at - b.at)[0] ?? null;
  }

  private start(me: Member, kind: ShareKind, m: { title?: string; aspect?: number; video: boolean; audio: boolean; thing?: string; anchor?: string }): void | Promise<void> {
    const what = kind === "voice" ? "voice" : "share";
    if (!me.here) return;
    if (me.guest) return this.deps.tell(me.id, { type: "refused", what, message: "Sign in to share" });
    if (kind !== "game") return this.begin(me, kind, m, null);
    this.pendingGames.delete(me.id);
    const found = m.thing ? this.deps.thing?.(m.thing) ?? null : null;
    if (!(found instanceof Promise)) return this.begin(me, kind, m, found);
    const request = Symbol();
    this.pendingGames.set(me.id, request);
    const finish = (thing: ThingBrief | null) => {
      if (this.pendingGames.get(me.id) !== request) return;
      this.pendingGames.delete(me.id);
      this.begin(me, kind, m, thing);
    };
    return found.then(finish, () => finish(null));
  }

  private begin(me: Member, kind: ShareKind, m: { title?: string; aspect?: number; video: boolean; audio: boolean; anchor?: string }, thing: ThingBrief | null): void {
    if (kind === "game" && !thing) return this.deps.tell(me.id, { type: "refused", what: "share", message: "Publish it for everyone first" });
    let role: Share["role"] = kind === "voice" ? "voice" : "origin";
    let origin: Held | null = null;
    if (kind !== "voice") {
      origin = this.originNear(me, m.anchor);
      if (origin) {
        const already = [...this.shares.values()].some((s) => s.host === me.id && s.role === "member" && s.anchorHost === origin!.host);
        const yes = this.yeses.get(key(origin.host, me.id));
        if (!already && !(yes && yes.until > this.deps.now())) return this.deps.tell(me.id, { type: "join:needed", anchor: brief(origin), kind, message: "Ask to join" });
        this.yeses.delete(key(origin.host, me.id));
        role = "member";
      }
    }
    // One of each kind at a time. A camera or voice share and a walking voice end each other.
    for (const old of [...this.shares.values()]) {
      if (old.host !== me.id) continue;
      const clash = slotOf(old.kind) === slotOf(kind) || (slotOf(old.kind) === "av" && kind === "voice") || (old.kind === "voice" && slotOf(kind) === "av");
      if (clash) this.end(old);
    }
    const aspect = typeof m.aspect === "number" && Number.isFinite(m.aspect) ? Math.max(0.3, Math.min(6, m.aspect)) : 16 / 9;
    const share: Held = {
      id: `sh_${this.deps.id(kind)}`, host: me.id, hostName: me.name, kind, title: role === "origin" ? tidy(m.title, WORLD_TALK.titleMax) || thing?.title || DEFAULT_TITLE[kind] : "",
      aspect, video: kind === "game" ? false : m.video === true, audio: m.audio === true, role, anchor: origin?.id ?? null, anchorHost: origin?.host ?? null,
      viewers: 0, max: WORLD_TALK.most, thing, at: this.deps.now(), audience: new Set(), ...(kind === "game" ? { seated: 0 } : {}),
      position: { x: me.x, y: me.y, z: me.z },
    };
    this.shares.set(share.id, share);
    this.show(share);
    this.settle();
  }

  private show(share: Held): void {
    const { audience: _a, ...plain } = share;
    this.all({ type: "share", share: plain });
  }

  /** A game's table says how many are at it. Only the table of a share that is still here, of that very thing, is heard. */
  seated(id: string, thing: string, count: number): void {
    const share = this.shares.get(id);
    const n = Math.max(0, Math.min(999, Math.round(Number.isFinite(count) ? count : 0)));
    if (!share || share.kind !== "game" || share.thing?.id !== thing || share.seated === n) return;
    share.seated = n;
    this.show(share);
  }

  /** Ends a share, and with a rooted one everything that was part of it. */
  private end(share: Held): void {
    if (!this.shares.delete(share.id)) return;
    this.all({ type: "share:end", id: share.id, host: share.host });
    if (share.role !== "origin") return;
    for (const [k, ask] of this.asks) if (ask.anchor === share.id) { this.asks.delete(k); this.deps.tell(ask.who, { type: "join:cancelled", anchor: share.id, who: ask.who, message: "It ended" }); }
    const others = [...this.shares.values()].some((s) => s.host === share.host && s.role === "origin");
    if (!others) for (const k of [...this.yeses.keys()]) if (k.startsWith(`${share.host}:`)) this.yeses.delete(k);
    for (const member of [...this.shares.values()]) if (member.anchor === share.id) this.end(member);
  }

  /** Who gets each share's picture and sound, after anyone moved, came, left, started or stopped. */
  settle(): void {
    const reach = WORLD_TALK.shareRadius ** 2;
    for (const share of [...this.shares.values()]) {
      const host = this.people.get(share.host);
      const origin = share.anchor ? this.shares.get(share.anchor) : null;
      const centre = share.role === "member" ? (origin ? this.people.get(origin.host) : undefined) : host;
      // A member lives and dies with its place in the circle.
      if (!host || !centre || (share.role === "member" && far2(host, centre) > reach)) { this.end(share); continue; }
    }
    for (const share of this.shares.values()) {
      const host = this.people.get(share.host)!;
      const centre = share.role === "member" ? this.people.get(this.shares.get(share.anchor!)!.host)! : host;
      const others = [...this.people.values()].filter((p) => p.here && p.id !== share.host);
      const next = new Set(nearest(centre, others, WORLD_TALK.shareRadius, share.max, (p) => !p.guest).map((p) => p.id));
      // A walking voice inside someone's circle is not put into what their audience hears.
      if (share.role === "voice") for (const o of this.shares.values()) if (o.role === "origin" && o.host !== share.host && far2(host, this.people.get(o.host)!) <= reach) for (const id of o.audience) next.delete(id);
      const add = [...next].filter((id) => !share.audience.has(id));
      const remove = [...share.audience].filter((id) => !next.has(id));
      if (!add.length && !remove.length) continue;
      share.audience = next;
      for (const id of add) {
        if (share.kind === "voice" && this.presence && !this.presence.sees(id, host.id)) {
          this.deps.tell(id, { type: "share:position", id: share.id, position: { x: host.x, y: host.y, z: host.z } });
        }
        this.deps.tell(id, { type: "watch", id: share.id, on: true });
      }
      for (const id of remove) this.deps.tell(id, { type: "watch", id: share.id, on: false });
      this.deps.tell(share.host, { type: "audience", id: share.id, add, remove });
      const viewers = next.size;
      if (viewers !== share.viewers) { share.viewers = viewers; this.show(share); }
    }
  }

  private ask(me: Member, kind: ShareKind, named?: string): void {
    if (me.guest || !me.here) return this.deps.tell(me.id, { type: "refused", what: "join", message: "Sign in to share" });
    const origin = this.originNear(me, named);
    if (!origin) return this.deps.tell(me.id, { type: "join:answer", anchor: null, yes: false, kind, message: "Nothing near to join" });
    if (origin.audience.size >= origin.max && !origin.audience.has(me.id)) return this.deps.tell(me.id, { type: "join:answer", anchor: brief(origin), yes: false, kind, message: "Full" });
    this.asks.set(key(origin.host, me.id), { anchor: origin.id, host: origin.host, who: me.id, kind });
    this.deps.tell(origin.host, { type: "join:asked", anchor: origin.id, who: me.id, name: me.name, kind });
    this.deps.tell(me.id, { type: "join:waiting", anchor: brief(origin) });
  }

  private cancel(me: Member, anchor: string): void {
    const origin = this.shares.get(anchor);
    const k = key(origin?.host ?? "", me.id);
    const had = this.asks.delete(k);
    this.yeses.delete(k);
    if (had && origin) this.deps.tell(origin.host, { type: "join:cancelled", anchor, who: me.id });
    this.deps.tell(me.id, { type: "join:cancelled", anchor, who: me.id });
  }

  private decide(me: Member, anchor: string, who: string, yes: boolean): void {
    const origin = this.shares.get(anchor);
    const ask = this.asks.get(key(me.id, who));
    if (!origin || origin.host !== me.id || !ask) return;
    this.asks.delete(key(me.id, who));
    const them = this.people.get(who);
    if (!them) return;
    const near = far2(them, me) <= WORLD_TALK.shareRadius ** 2;
    const ok = yes && near && (origin.audience.size < origin.max || origin.audience.has(who));
    if (ok) this.yeses.set(key(me.id, who), { kind: ask.kind, until: this.deps.now() + WORLD_TALK.yesSeconds * 1000 });
    this.deps.tell(who, { type: "join:answer", anchor: brief(origin), yes: ok, kind: ask.kind, message: ok ? "Joined" : yes ? "Too far" : "Not now" });
  }

  private kick(me: Member, id: string): void {
    const member = this.shares.get(id);
    if (!member || member.role !== "member" || member.anchorHost !== me.id) return;
    this.deps.tell(member.host, { type: "kicked", anchor: member.anchor!, message: "Ask again to join" });
    this.end(member);
    this.settle();
  }

  /** Passes an introduction between a share's host and one of its audience. Nothing else is passed on. */
  private pass(me: Member, to: string, id: string, data: unknown): void {
    const share = this.shares.get(id);
    if (!share || !this.people.has(to)) return;
    const allowed = (share.host === me.id && share.audience.has(to)) || (share.host === to && share.audience.has(me.id));
    if (allowed) this.deps.tell(to, { type: "rtc", from: me.id, share: id, data });
  }
}
