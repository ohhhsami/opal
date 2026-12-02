// The ball in the pen. Loose, it falls, bounces, rolls and stays inside the pen. Held, it rides in front of
// whoever has it. Thrown between players, the game moves it and this only keeps out of the way.
import { inPen } from "./areas.ts";
import type { Areas } from "./areas.ts";

export const BALL_R = 0.12;

export class Ball {
  x = 0;
  y = BALL_R;
  z = 0;
  vx = 0;
  vy = 0;
  vz = 0;
  /** How far it has rolled, as an angle, and the way it rolls. */
  spin = 0;
  roll = 0;
  held = false;

  /** Where a hatchling carries it: just in front, at chest height. */
  static carried(p: { x: number; z: number; y: number; heading: number }): { x: number; y: number; z: number } {
    return { x: p.x + Math.sin(p.heading) * 0.2, y: 0.3 + p.y, z: p.z + Math.cos(p.heading) * 0.2 };
  }

  drop(x: number, z: number): void {
    this.x = x;
    this.z = z;
    this.y = BALL_R;
    this.vx = this.vy = this.vz = 0;
  }

  kick(vx: number, vy: number, vz: number): void {
    this.vx = vx;
    this.vy = vy;
    this.vz = vz;
    this.held = false;
  }

  step(dt: number, areas: Areas, holder: { x: number; z: number; y: number; heading: number } | null, flying: boolean): void {
    if (holder) {
      const at = Ball.carried(holder);
      this.x = at.x;
      this.y = at.y;
      this.z = at.z;
      this.vx = this.vy = this.vz = 0;
      return;
    }
    if (flying) return;
    this.vy -= 9.8 * dt;
    this.y += this.vy * dt;
    if (this.y <= BALL_R) {
      this.y = BALL_R;
      this.vy = this.vy < -0.9 ? -this.vy * 0.52 : 0;
      const drag = Math.exp(-1.5 * dt);
      this.vx *= drag;
      this.vz *= drag;
    }
    this.x += this.vx * dt;
    this.z += this.vz * dt;
    const p = inPen(areas, this.x, this.z, BALL_R);
    // The pen's edge sends it back in, softer: off a side, only its way across that side turns round.
    if (p.x !== this.x) this.vx *= -0.5;
    if (p.z !== this.z) this.vz *= -0.5;
    this.x = p.x;
    this.z = p.z;
    const speed = Math.hypot(this.vx, this.vz);
    if (speed > 0.02) {
      this.spin += (speed * dt) / BALL_R;
      this.roll = Math.atan2(this.vx, this.vz);
    }
  }
}
