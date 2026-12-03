// The hatchlings' life at room level. They play in the pen, and the pen has a game of the moment that changes
// every few minutes: catch, tag, football, follow the leader. Between bouts they wander or bounce on the pad.
// They never walk through each other. A few at a time tire and nap on a bean bag. One with work to do walks to
// the board, hops up on a step and stays there, facing it, until it is done. No three.js here: the scene only draws what this says.
import { areasFor, inPen, onPen, penSpot, tableFor } from "./areas.ts";
import type { Areas, Table } from "./areas.ts";
import { Ball } from "./ball.ts";
import { Catch } from "./catch.ts";
import { GAMES, mulberry, NEAR, RUN, turn, WALK } from "./body.ts";
import type { Body, GameName, Meeting, Mode, Pose, Resident } from "./body.ts";
import { choose } from "./play.ts";
import { arrange, type Layout, LIMITS } from "./layout.ts";
import { bedOf, getUp } from "./naps.ts";
import { boardsOf, boothsOf, placeAll, tvsOf } from "./places.ts";
import { apart, around, BODY, ROAMING } from "./steer.ts";
import { aloft, beside, drift, flyStep, HEIGHTS, inSky, skySpot, nearest, own, PASS, shy } from "./wing.ts";

export { GAMES, RUN } from "./body.ts";
export type { GameName, Meeting, Pose, Resident, Want } from "./body.ts";

export class Life {
  areas: Areas = areasFor(2.6);
  /** The areas with the back row at rest: what the room is laid out from each time. */
  private home: Areas = this.areas;
  /** The back row, the boards, the TVs and the tables as the room fills, and how the camera fits it. */
  layout: Layout = arrange(this.areas, { tvs: 0, workers: 0, lines: 0, tables: 0, booths: 0 }, 2.6);
  /** How far the window shows to either side, and how many lines the boards have to hold. */
  private seen = 2.6;
  private lines = 0;
  readonly ball = new Ball();
  t = 0;
  readonly bodies = new Map<string, Body>();
  /** Tables set out for those who are talking to each other. */
  tables: Table[] = [];
  private meetings: Meeting[] = [];
  /** The talks as given, kept so they are seated again whenever who is here or the room's room changes. */
  private talks: Meeting[] = [];
  private inTheWay: { id: string; x: number; z: number; asleep: number; aloft?: boolean }[] = [];
  readonly catching = new Catch(this);
  rand: () => number;
  /** The game of the moment, and when the pen tires of it. */
  playing: GameName = "catch";
  private playingUntil = 0;

  constructor(seed = 7) {
    this.rand = mulberry(seed);
    this.ball.drop(this.areas.pen.x + 0.3, this.areas.pen.z + 0.2);
  }

  /** How far the floor can be seen to either side. The areas keep inside it. */
  setReach(reach: number): void {
    const before = this.areas.reach;
    this.seen = reach;
    this.home = this.areas = areasFor(reach);
    this.rearrange(this.areas.reach !== before);
    const p = inPen(this.areas, this.ball.x, this.ball.z);
    if (!this.ball.held && this.areas.reach !== before) this.ball.drop(p.x, p.z);
  }

  /** How many lines the boards hold now: a new board comes up when one is full. */
  setLines(n: number): void {
    if (n === this.lines) return;
    this.lines = n;
    this.rearrange(false);
  }

  /** Lays the room out again for who wants what. Whoever was settled somewhere is settled there still, in its new place. */
  private rearrange(force: boolean): void {
    const all = [...this.bodies.values()].filter((b) => !b.egg);
    // A hatchling in two talks sits at the first. A talk needs two of them here to have a table.
    const sat = new Set<string>();
    const seated: Meeting[] = [];
    for (const m of this.talks) {
      const who = m.who.filter((id) => this.bodies.has(id) && !sat.has(id));
      if (who.length < 2 || seated.length === LIMITS.tables) continue;
      who.forEach((id) => sat.add(id));
      seated.push({ id: m.id, who });
    }
    const gamers = all.filter((b) => b.want === "game" && !sat.has(b.id)).length;
    const workers = all.filter((b) => b.want === "work" && !sat.has(b.id)).length;
    const callers = all.filter((b) => b.want === "call" && !sat.has(b.id)).length;
    // A bean bag for each one here, an egg too.
    const want = { tvs: gamers, workers, lines: this.lines, tables: seated.length, booths: callers, bags: this.bodies.size };
    let next = arrange(this.home, want, this.seen);
    // Those whose computer is at work with no TV free go to a board instead.
    if (next.tvs.length < gamers) next = arrange(this.home, { ...want, workers: workers + gamers - next.tvs.length }, this.seen);
    // Those past the tables there is room for carry on their talk where they are.
    const meetings = seated.slice(0, next.tables.length);
    const moved = JSON.stringify(next) !== JSON.stringify(this.layout) || JSON.stringify(meetings) !== JSON.stringify(this.meetings);
    if (!moved && !force) return;
    this.layout = next;
    this.areas = { ...this.areas, nest: next.nest, board: next.boards[0]! };
    this.meetings = meetings;
    this.tables = [];
    this.setTables();
    const settled = [...this.bodies.values()].filter((b) => b.there && !b.up && (b.mode === "nap" || b.mode === "work" || b.mode === "meet" || b.mode === "game" || b.mode === "call"));
    this.duties();
    settled.forEach((b) => this.arrive(b));
  }

  /** Who lives here now, and what each has to do. Newcomers start where they belong. */
  sync(residents: Resident[]): void {
    const ids = new Set(residents.map((r) => r.id));
    const fresh: string[] = [];
    for (const b of [...this.bodies.values()]) if (!ids.has(b.id)) { this.release(b); this.bodies.delete(b.id); }
    for (const r of residents) {
      const b = this.bodies.get(r.id);
      if (b) { b.want = r.want; b.flies = !!r.flies; b.egg = !!r.egg; continue; }
      fresh.push(r.id);
      const at = penSpot(this.areas, this.rand, 0.3);
      this.bodies.set(r.id, {
        id: r.id, want: r.want, flies: !!r.flies, egg: !!r.egg,
        x: at.x, z: at.z, y: 0, heading: (this.rand() - 0.5) * 0.8, pace: 0, walked: 0, aloft: false, alt: HEIGHTS[0] + own(r.id, 1) * (HEIGHTS[1] - HEIGHTS[0]), asleep: 0, working: false,
        seated: false, talking: false, gaming: false, calling: false, mode: "wander", tx: 0, tz: 0, speed: WALK, until: 0, next: this.rand() * 2.5, since: this.t, other: null, there: true, face: null,
        tired: this.rand() * 40, naps: 55 + this.rand() * 60, vel: 0, through: false, loop: 0, cx: 0, cz: 0, wide: 0, dir: 1, turn: 0, tier: (own(r.id, 2) < 0.5 ? -1 : 1) * (0.28 + own(r.id, 3) * 0.3), jumpAt: -1, jumpH: 0, rest: 0, bag: -1, up: false, flip: 1, stuckAt: 0, away: 0, sx: 0, sz: 0,
      });
      const made = this.bodies.get(r.id)!;
      made.tx = made.x;
      made.tz = made.z;
    }
    this.rearrange(false);
    this.duties();
    // Whoever starts out asleep or at work is already there, not on the way.
    for (const id of fresh) {
      const b = this.bodies.get(id)!;
      if (b.mode !== "wander") this.arrive(b);
    }
  }

  /** Who has been talking to whom. Each talk gets a table outside the pen, and its hatchlings gather round it. */
  meet(meetings: Meeting[]): void {
    this.talks = meetings;
    this.rearrange(false);
    this.setTables();
    this.duties();
  }

  /** The k-th talk sits at the k-th table, the first nearest the pen and the rest further left. */
  private setTables(): void {
    this.tables = this.meetings.flatMap((m, k) => {
      const at = this.layout.tables[k];
      return at ? [this.tables.find((t) => t.id === m.id && t.x === at.x) ?? tableFor(m.id, at)] : [];
    });
  }

  /** Take up a game now, for this many seconds. */
  play(game: GameName, seconds: number): void {
    this.playing = game;
    this.playingUntil = this.t + seconds;
  }

  pose(id: string): Pose | undefined {
    return this.bodies.get(id);
  }

  /** On its way to its board, a table, its TV or a booth, and not there yet: the only time it leaves a trace. */
  bound(id: string): boolean {
    const b = this.bodies.get(id);
    return !!b && !b.there && !b.up && (b.mode === "work" || b.mode === "meet" || b.mode === "game" || b.mode === "call");
  }

  /** Everyone goes straight to where they belong and holds still: for reduced motion. */
  settle(): void {
    for (const b of this.bodies.values()) if (b.up) this.free(b, 0);
    this.duties();
    for (const b of this.bodies.values()) this.arrive(b);
  }

  step(dt: number): void {
    const d = Math.min(0.1, Math.max(0, dt));
    if (d === 0) return;
    this.t += d;
    if (this.t >= this.playingUntil) {
      // Every few minutes the pen takes up a different game.
      const others = GAMES.filter((g) => g !== this.playing || this.playingUntil === 0);
      this.playing = others[Math.floor(this.rand() * others.length)]!;
      this.playingUntil = this.t + 130 + this.rand() * 90;
    }
    this.duties();
    for (const b of this.bodies.values()) b.aloft = aloft(b);
    for (const b of this.bodies.values()) this.think(b, d);
    this.catching.step();
    // What a walker steers round: everyone else, and the tables.
    // A booth in use is walked round too: its hatchling is inside.
    this.inTheWay = [...this.bodies.values(), ...this.tables.map((t) => ({ id: "", x: t.x, z: t.z, asleep: 0 })), ...this.booths().map((b) => ({ id: "", x: b.x, z: b.z - 0.12, asleep: 0 }))];
    for (const b of this.bodies.values()) this.move(b, d);
    this.apart();
    this.ball.step(d, this.areas, this.catching.holder(), this.catching.game?.state === "fly");
  }

  // ---- what each one has to do ---------------------------------------------------------------
  private duties(): void {
    // Those whose computer is at work sit at a TV, as many as there are TVs. The others go to a board.
    const tvs = new Set([...this.bodies.values()].filter((b) => b.want === "game" && !b.egg && !this.meetings.some((m) => m.who.includes(b.id))).slice(0, this.layout.tvs.length).map((b) => b.id));
    // Those writing through a channel stand in a booth, as many as there are booths. The others carry on.
    const booths = new Set([...this.bodies.values()].filter((b) => b.want === "call" && !b.egg && !this.meetings.some((m) => m.who.includes(b.id))).slice(0, this.layout.booths.length).map((b) => b.id));
    for (const b of this.bodies.values()) {
      // Talking comes first: one who is answering another does it at the table, not at the board or the TV.
      const duty: Mode | null = b.egg ? "nap" : this.meetings.some((m) => m.who.includes(b.id)) ? "meet" : b.want === "sleep" ? "nap" : b.want === "game" ? (tvs.has(b.id) ? "game" : "work") : b.want === "work" ? "work" : b.want === "call" && booths.has(b.id) ? "call" : null;
      // One getting up walks clear of the bean bags before it takes up anything else.
      if (b.up && duty !== "nap") continue;
      if (duty && (b.mode !== duty || (duty === "nap" && b.until !== Infinity))) {
        this.release(b);
        b.up = false;
        if (b.mode !== duty) b.since = this.t;
        b.mode = duty;
        b.through = false;
        b.loop = 0;
        b.working = false;
        b.gaming = false;
        b.calling = false;
        b.until = Infinity;
        b.speed = duty === "nap" ? WALK : RUN;
        b.there = false;
      } else if (!duty && b.mode === "nap" && b.until === Infinity) this.rise(b);
      else if (!duty && (b.mode === "work" || b.mode === "meet" || b.mode === "game" || b.mode === "call")) this.free(b, 0.4);
    }
    placeAll(this.bodies, this.meetings, this.tables, this.areas, this.layout, this.t);
  }

  /** The TVs set out, and which board each at work stands at. */
  tvs(): { id: string; x: number; z: number }[] { return tvsOf(this.bodies.values(), this.layout); }
  /** The phone booths set out, and who is in each. */
  booths(): { id: string; x: number; z: number }[] { return boothsOf(this.bodies.values(), this.layout); }
  boardOf(): Map<string, number> { return boardsOf(this.bodies.values(), this.layout); }

  /** The steps set out at the boards, one under each who is working there or on the way. */
  steps(): { x: number; z: number; h: number }[] { return [...this.bodies.values()].filter((b) => b.mode === "work" && b.rest > 0).map((b) => ({ x: b.tx, z: b.tz, h: b.rest })); }

  private arrive(b: Body): void {
    // A sleeper is put on its own bag, not at a turn on the way to it.
    if (b.mode === "nap") { const bed = bedOf(b, this.areas); b.tx = bed.x; b.tz = bed.z; b.rest = bed.y; }
    b.x = b.tx;
    b.z = b.tz;
    b.there = true;
    b.pace = 0;
    if (b.face !== null) b.heading = b.face;
    b.asleep = b.mode === "nap" ? 1 : 0;
    b.working = b.mode === "work";
    b.gaming = b.mode === "game";
    b.calling = b.mode === "call";
    b.y = b.mode === "nap" || b.mode === "work" ? b.rest : 0;
    if (b.mode === "meet") b.heading = b.face ?? 0;
  }

  /** Back to the pen with nothing in particular to do. */
  free(b: Body, wait: number): void {
    this.release(b);
    b.up = false;
    b.mode = "wander";
    b.other = null;
    b.face = null;
    b.next = this.t + wait;
    const p = b.flies ? inSky(this.areas, b.x, b.z) : inPen(this.areas, b.x, b.z, 0.3);
    b.tx = p.x;
    b.tz = p.z;
    b.speed = WALK;
  }

  /** Awake: it gets up and walks clear of the bean bags, and is free once it is. */
  private rise(b: Body): void {
    Object.assign(b, { up: true, until: this.t, there: false, speed: WALK });
  }

  /** Lets go of whatever it shared: the game it was in, the one it was chasing. */
  private release(b: Body): void {
    if (this.catching.game?.players.includes(b.id)) this.catching.end();
    const o = b.other ? this.bodies.get(b.other) : null;
    b.other = null;
    if (o && (o.mode === "chase" || o.mode === "flee")) { o.other = null; this.free(o, 0.3); }
    // Whoever was following it in a line is let go too.
    for (const f of this.bodies.values()) if (f.mode === "follow" && f.other === b.id) { f.other = null; f.mode = "wander"; this.free(f, 0.3); }
  }

  private think(b: Body, dt: number): void {
    if (b.mode !== "nap") b.tired += dt;
    const o = b.other ? this.bodies.get(b.other) : undefined;
    switch (b.mode) {
      case "wander":
        // One hanging in the air moves off as soon as another comes near, and one hemmed in gives up where it was going.
        if (b.aloft) {
          const crowd = nearest(this.bodies.values(), b);
          if (b.there ? crowd < 1.1 : crowd < 0.7 && this.t >= b.next + 1.2) { b.loop = 0; b.next = this.t; choose(this, b); break; }
        }
        if (b.there && this.t >= b.next) choose(this, b);
        break;
      case "nap":
        if (b.up) { if (!getUp(b, this.areas)) this.free(b, 0.6); }
        else if (this.t >= b.until) { b.tired = 0; b.naps = 55 + this.rand() * 60; this.rise(b); }
        break;
      case "chase":
        if (!o || this.t >= b.until) { this.free(b, 0.6); break; }
        b.tx = o.x;
        b.tz = o.z;
        if (b.flies) b.alt = beside(b, o);
        if (Math.hypot(o.x - b.x, o.z - b.z) < BODY * 2 + 0.09 && this.t >= b.next) {
          // Tagged: they swap, and the new chaser gives the other a head start.
          b.mode = "flee";
          o.mode = "chase";
          o.next = this.t + 0.9;
          b.next = 0;
          o.speed = RUN * 1.06;
          this.jump(b, 0.16);
          this.jump(o, 0.1);
        }
        break;
      case "flee":
        if (!o) { this.free(b, 0.6); break; }
        if (this.t >= b.next || b.there) {
          const away = Math.atan2(b.x - o.x, b.z - o.z) + (this.rand() - 0.5) * 1.6;
          const p = b.flies ? inSky(this.areas, b.x + Math.sin(away) * 1.6, b.z + Math.cos(away) * 1.6) : inPen(this.areas, b.x + Math.sin(away) * 1.1, b.z + Math.cos(away) * 1.1, 0.2);
          // Cornered at the edge: cut across the pen instead.
          const stuck = Math.hypot(p.x - b.x, p.z - b.z) < 0.5;
          const out = stuck && b.flies ? skySpot(this.areas, this.rand) : null;
          // Each dodge is to a new height too.
          if (b.flies) b.alt = HEIGHTS[0] + this.rand() * (HEIGHTS[1] - HEIGHTS[0]);
          b.tx = out ? out.x : stuck ? this.areas.pen.x + (this.rand() - 0.5) * this.areas.pen.rx : p.x;
          b.tz = out ? out.z : stuck ? this.areas.pen.z + (this.rand() - 0.5) * this.areas.pen.rz : p.z;
          b.next = this.t + 0.5 + this.rand() * 0.5;
          b.speed = RUN;
        }
        break;
      case "kick":
        if (this.t >= b.until || this.ball.held || this.catching.game) { this.free(b, 0.5); break; }
        b.tx = this.ball.x;
        b.tz = this.ball.z;
        if (Math.hypot(this.ball.x - b.x, this.ball.z - b.z) < 0.27 && this.ball.y < 0.3 && this.t >= b.next) {
          const to = this.spot(0.35);
          const a = Math.atan2(to.x - b.x, to.z - b.z);
          const power = 1.5 + this.rand() * 1.1;
          this.ball.kick(Math.sin(a) * power, 1 + this.rand() * 1.4, Math.cos(a) * power);
          this.jump(b, 0.1);
          b.next = this.t + 0.5;
        }
        break;
      case "lead":
        if (this.t >= b.until) { this.free(b, 0.5); break; }
        if (b.there) {
          const up = b.flies ? skySpot(this.areas, this.rand) : null;
          const p = up ?? this.spot(0.3);
          if (up) b.alt = up.alt;
          b.tx = p.x;
          b.tz = p.z;
          b.there = false;
        }
        break;
      case "follow":
        if (!o) { this.free(b, 0.5); break; }
        // A place behind the one in front, kept at a body's length.
        b.tx = o.x - Math.sin(o.heading) * (BODY * 2 + 0.12);
        b.tz = o.z - Math.cos(o.heading) * (BODY * 2 + 0.12);
        b.speed = Math.hypot(b.tx - b.x, b.tz - b.z) > 0.5 ? RUN : RUN * 0.72;
        if (b.flies) b.alt = beside(b, o);
        break;
      case "bounce":
        if (this.t >= b.until) { this.jump(b, 0.2); this.free(b, 0.2); }
        break;
      default:
        break;
    }
  }

  /** A place on the pen's floor. */
  spot(margin: number): { x: number; z: number } {
    return penSpot(this.areas, this.rand, margin);
  }

  jump(b: Body, height: number): void {
    b.jumpAt = this.t;
    b.jumpH = height;
  }

  // ---- moving --------------------------------------------------------------------------------

  private move(b: Body, dt: number): void {
    if (ROAMING.includes(b.mode)) {
      const p = b.aloft ? inSky(this.areas, b.tx, b.tz) : inPen(this.areas, b.tx, b.tz, 0.12);
      b.tx = p.x;
      b.tz = p.z;
    }
    if (b.mode === "wander" && !b.aloft && !b.there && Math.hypot(b.tx - b.x, b.tz - b.z) < BODY * 3 && onPen(this.areas, b.x, b.z)) {
      // Someone is standing where it meant to go: near enough.
      for (const o of this.bodies.values()) if (o !== b && Math.hypot(o.x - b.tx, o.z - b.tz) < BODY * 2) { b.tx = b.x; b.tz = b.z; break; }
    }
    const dx = b.tx - b.x;
    const dz = b.tz - b.z;
    const d = Math.hypot(dx, dz);
    const holdsStill = b.asleep > 0.6 && b.mode === "nap";
    const waits = (b.mode === "chase" || b.mode === "kick") && this.t < b.next;
    let pace = 0;
    // One flying on through a place has reached it once it is near, and is already on its way to the next.
    if (b.aloft && b.through && b.mode === "wander" && d < PASS) {
      b.there = true;
      b.x += Math.sin(b.heading) * b.vel * dt;
      b.z += Math.cos(b.heading) * b.vel * dt;
      b.walked += b.vel * dt;
      pace = Math.min(1, b.vel / RUN);
    } else if (d > NEAR && !holdsStill && !waits) {
      const way = around(this.inTheWay, b, dx / d, dz / d, d);
      // In the air, keeping clear of the others comes before getting anywhere.
      const [ux, uz] = b.aloft && b.mode !== "chase" && b.mode !== "nap" ? shy(this.bodies.values(), b, way[0], way[1], dt) : way;
      let stepped = Math.min(d, b.speed * dt);
      if (b.flies) {
        stepped = flyStep(b, ux, uz, d, dt);
        pace = Math.min(1, b.vel / RUN);
      } else {
        b.x += ux * stepped;
        b.z += uz * stepped;
        b.heading = turn(b.heading, Math.atan2(ux, uz), dt * 10);
        pace = Math.min(1, b.speed / RUN) * Math.min(1, d / 0.2 + 0.4);
      }
      b.walked += stepped;
      // Up onto the step at the board with a hop.
      if (b.mode === "work" && !b.flies && d > 0.3 && d - stepped <= 0.3) this.jump(b, 0.16);
      b.there = false;
    } else {
      // One that has just lain down has no place yet: it is not there until it has one and is at it.
      if (d <= NEAR && !(b.mode === "nap" && b.bag < 0 && !b.up)) b.there = true;
      // One with a place of its own settles onto it exactly: the last little way is a glide, not a step.
      if (d <= NEAR && d > 1e-4 && !ROAMING.includes(b.mode) && b.mode !== "catch" && b.mode !== "bounce") { const k = 1 - Math.exp(-dt * 8); b.x += dx * k; b.z += dz * k; }
      if (b.flies && !holdsStill) {
        drift(b, dt);
        pace = Math.min(1, b.vel / RUN);
      } else b.vel = 0;
      if (b.face !== null) b.heading = turn(b.heading, b.face, dt * 5);
    }
    if (b.aloft && b.mode !== "nap") {
      // Its arc may carry it wide: it stays in the room's air, and never across the face of the board. One come
      // up from a bean bag outside that air flies in: it is never put there.
      const p = inSky(this.areas, b.x, b.z);
      if (Math.hypot(p.x - b.x, p.z - b.z) < 0.1) { b.x = p.x; b.z = p.z; }
    }
    b.pace += (pace - b.pace) * (1 - Math.exp(-dt * 10));
    b.working = b.mode === "work" && b.there;
    b.gaming = b.mode === "game" && b.there;
    b.calling = b.mode === "call" && b.there;
    const sleeping = b.mode === "nap" && b.there && this.t < b.until - 0.8;
    b.asleep += ((sleeping ? 1 : 0) - b.asleep) * (1 - Math.exp(-dt * 2.6));

    // Height: a jump, the pad's spring, the bed's cushion, the step at the board. Its gait is its own to draw.
    let y = 0;
    if (b.jumpAt >= 0) {
      const u = (this.t - b.jumpAt) / 0.42;
      if (u < 1) y += Math.sin(Math.PI * u) * b.jumpH;
      else b.jumpAt = -1;
    }
    if (b.mode === "bounce" && b.there) y += Math.abs(Math.sin(this.t * 4.4)) * 0.5;
    if (b.mode === "nap") y += b.up ? b.rest : b.rest * Math.max(0, 1 - d / 0.35);
    if (b.mode === "work") y += b.rest * Math.min(1, Math.max(0, 1.5 - d / 0.2));
    b.y = y;
  }

  private apart(): void {
    const all = [...this.bodies.values()];
    const loose = all.filter((b) => ROAMING.includes(b.mode) && !b.aloft);
    // Nobody walks through a table. That comes first, so being moved off one never leaves two sharing the floor.
    for (const t of this.tables) for (const b of all) {
      if (b.aloft) continue;
      const dx = b.x - t.x;
      const dz = b.z - t.z;
      const d = Math.hypot(dx, dz) || 0.001;
      const gap = t.r + BODY * 0.7;
      if (d < gap) { b.x += (dx / d) * (gap - d); b.z += (dz / d) * (gap - d); }
    }
    apart(all, this.areas);
    // A loose ball rolls away from whoever runs into it.
    if (this.catching.game || this.ball.held || this.ball.y > 0.25) return;
    for (const b of loose) {
      const dx = this.ball.x - b.x;
      const dz = this.ball.z - b.z;
      const d = Math.hypot(dx, dz) || 0.001;
      if (d < 0.22 && b.pace > 0.3 && b.mode !== "kick") this.ball.kick((dx / d) * 1.2 * b.pace, 0.3, (dz / d) * 1.2 * b.pace);
    }
  }
}
