// Catch: two or three stand in a ring and throw the ball round. Whoever starts fetches the ball first.
import { inPen } from "./areas.ts";
import { Ball } from "./ball.ts";
import { RUN } from "./body.ts";
import type { Body, Game, Pose } from "./body.ts";
import type { Life } from "./life.ts";

/** How far in from the pen's sides the players stand. */
const EDGE = 0.42;

export class Catch {
  game: Game | null = null;
  private life: Life;
  constructor(life: Life) {
    this.life = life;
  }

  start(b: Body, free: Body[]): void {
    const near = [...free].sort((p, q) => Math.hypot(p.x - b.x, p.z - b.z) - Math.hypot(q.x - b.x, q.z - b.z)).slice(0, this.life.rand() < 0.5 ? 2 : 1);
    const players = [b, ...near];
    const a = this.life.areas.pen;
    const ring = Math.min(0.5 + players.length * 0.1, a.rz - 0.25);
    // Anywhere on the pen's floor the ring fits, far enough from its sides that nobody is shut in a corner behind a player.
    const cx = a.x + (this.life.rand() - 0.5) * Math.max(0, a.rx - ring * 1.25 - EDGE) * 2;
    const cz = a.z + (this.life.rand() - 0.5) * Math.max(0, a.rz - ring - EDGE) * 2;
    const start = this.life.rand() * Math.PI * 2;
    players.forEach((p, i) => {
      const angle = start + (i / players.length) * Math.PI * 2;
      const at = inPen(this.life.areas, cx + Math.cos(angle) * ring * 1.25, cz + Math.sin(angle) * ring, EDGE);
      Object.assign(p, { mode: "catch", tx: at.x, tz: at.z, speed: RUN, there: false, face: null, other: null });
    });
    this.game = { players: players.map((p) => p.id), holder: 0, to: 0, state: "gather", t0: this.life.t, dur: 0, from: [0, 0, 0], apex: 0, until: this.life.t + 16 + this.life.rand() * 10, leapt: false, home: { x: b.tx, z: b.tz } };
  }

  end(): void {
    const g = this.game;
    if (!g) return;
    this.game = null;
    if (this.life.ball.held) this.life.ball.kick((this.life.rand() - 0.5) * 0.8, 0.8, (this.life.rand() - 0.5) * 0.8);
    this.life.ball.held = false;
    for (const id of g.players) {
      const p = this.life.bodies.get(id);
      if (p?.mode === "catch") this.life.free(p, 0.4 + this.life.rand());
    }
  }

  holder(): Pose | null {
    const g = this.game;
    return g && this.life.ball.held ? (this.life.bodies.get(g.players[g.holder]!) ?? null) : null;
  }

  step(): void {
    const g = this.game;
    if (!g) return;
    const players = g.players.map((id) => this.life.bodies.get(id)!);
    const holder = players[g.holder]!;
    for (const p of players) if (p.there) p.face = Math.atan2(this.life.ball.x - p.x, this.life.ball.z - p.z);
    if (g.state === "gather") {
      // Whoever starts fetches the ball, then takes its place in the ring.
      if (!this.life.ball.held) {
        const reached = Math.hypot(this.life.ball.x - holder.x, this.life.ball.z - holder.z) < 0.28;
        holder.tx = reached ? g.home.x : this.life.ball.x;
        holder.tz = reached ? g.home.z : this.life.ball.z;
        holder.there = false;
        if (reached) {
          this.life.ball.held = true;
          this.life.jump(holder, 0.08);
        }
      }
      if ((this.life.ball.held && players.every((p) => p.there)) || this.life.t - g.t0 > 9) {
        if (!this.life.ball.held) return this.end();
        g.state = "hold";
        g.t0 = this.life.t;
      }
      return;
    }
    if (g.state === "hold") {
      if (this.life.t - g.t0 < 0.55) return;
      if (this.life.t >= g.until) return this.end();
      g.to = (g.holder + 1 + Math.floor(this.life.rand() * (players.length - 1))) % players.length;
      const to = players[g.to]!;
      const d = Math.hypot(to.x - holder.x, to.z - holder.z);
      g.from = [this.life.ball.x, this.life.ball.y, this.life.ball.z];
      g.dur = 0.62 + d * 0.24;
      g.apex = 0.45 + d * 0.22;
      g.state = "fly";
      g.t0 = this.life.t;
      g.leapt = false;
      this.life.ball.held = false;
      this.life.jump(holder, 0.1);
      return;
    }
    const to = players[g.to]!;
    const u = Math.min(1, (this.life.t - g.t0) / g.dur);
    const at = Ball.carried(to);
    this.life.ball.x = g.from[0] + (at.x - g.from[0]) * u;
    this.life.ball.z = g.from[2] + (at.z - g.from[2]) * u;
    this.life.ball.y = g.from[1] + (at.y - g.from[1]) * u + 4 * g.apex * u * (1 - u);
    this.life.ball.spin += 0.2;
    if (!g.leapt && this.life.t - g.t0 > g.dur - 0.2) { g.leapt = true; this.life.jump(to, 0.14); }
    if (u >= 1) {
      g.holder = g.to;
      g.state = "hold";
      g.t0 = this.life.t;
      this.life.ball.held = true;
    }
  }
}
