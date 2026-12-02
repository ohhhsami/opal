// How one on the wing gets about: it has the air of the whole room, not just the pen, and it has momentum.
import type { Areas } from "./areas.ts";
import { RUN, turn, WALK } from "./body.ts";
import type { Body } from "./body.ts";
import { mayNap } from "./naps.ts";

/** How near a place it flies on through counts as reached. */
export const PASS = 0.4;

/** How high it flies, lowest to highest. Each stretch of flight picks a height of its own. */
export const HEIGHTS = [0.95, 2] as const;

/**
 * A point kept inside the room's air: as wide as the floor that can be seen, and never over to the board's side,
 * where from anywhere in the room it would come between you and the list.
 */
export function inSky(a: Areas, x: number, z: number): { x: number; z: number } {
  const wide = a.reach - 0.35;
  const edge = a.board.x - a.board.w / 2 - 0.45;
  return { x: Math.min(edge, Math.max(-wide, x)), z: Math.min(2.15, Math.max(-0.95, z)) };
}

/** A number from 0 to 1 that is this hatchling's own, the same every time: what sets it apart in the air. */
export function own(id: string, salt: number): number {
  let h = 2166136261 ^ salt;
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619);
  return (((h ^ (h >>> 15)) >>> 0) % 1000) / 1000;
}

/** A height of its own beside another's: above or below by its tier, and still inside the room's air. */
export const beside = (b: Body, o: Body): number => {
  const at = o.alt + b.tier;
  return at > HEIGHTS[1] || at < HEIGHTS[0] ? o.alt - b.tier : at;
};

export function skySpot(a: Areas, rand: () => number): { x: number; z: number; alt: number } {
  const p = inSky(a, (rand() * 2 - 1) * a.reach, -0.95 + rand() * 3.1);
  return { ...p, alt: HEIGHTS[0] + rand() * (HEIGHTS[1] - HEIGHTS[0]) };
}

/**
 * True while it is up in the air and free to go where it likes: those on the floor are no concern of its. On its
 * way to bed it is in the air until it is over its own bean bag.
 */
export const aloft = (b: Pick<Body, "flies" | "egg" | "mode" | "there" | "up">): boolean =>
  b.flies && !b.egg && (["wander", "chase", "flee", "lead", "follow"].includes(b.mode) || (b.mode === "nap" && !b.there && !b.up));

/**
 * One step of flight toward a place `d` away in the direction (ux, uz). It swings round in an arc, slows to
 * turn back on itself, and eases in. Gives back how far it went.
 */
export function flyStep(b: Body, ux: number, uz: number, d: number, dt: number): number {
  const want = Math.atan2(ux, uz);
  b.heading = turn(b.heading, want, dt * (2.4 + 4 * (1 - Math.min(1, b.vel / RUN))));
  const off = Math.abs(((want - b.heading + Math.PI * 3) % (Math.PI * 2)) - Math.PI);
  // Flying on through a place it does not slow for it, only for the turn.
  const aim = b.speed * (b.through ? 1 : Math.min(1, d / 0.55 + 0.15)) * Math.max(b.through ? 0.45 : 0.15, Math.cos(off));
  b.vel += (aim - b.vel) * (1 - Math.exp(-dt * (aim > b.vel ? 2.6 : 6)));
  const stepped = Math.min(d, b.vel * dt);
  // The last stretch is straight in, so it never circles the place it wants.
  const k = b.through ? 1 : Math.min(1, Math.max(0, (d - 0.12) / 0.2));
  const hx = Math.sin(b.heading) * k + ux * (1 - k);
  const hz = Math.cos(b.heading) * k + uz * (1 - k);
  const n = Math.hypot(hx, hz) || 1;
  b.x += (hx / n) * stepped;
  b.z += (hz / n) * stepped;
  return stepped;
}

/** How near another on the wing has to be before it starts to veer off, and how near in height before it rises or sinks away. */
export const SHY = { reach: 1.9, height: 0.6 };

/**
 * The way to go, bent away from everyone else in the air: the nearer they are, the harder it veers, until being
 * clear of them matters more than where it was going. It moves off in height too, up from one below it and down
 * from one above.
 */
export function shy(others: Iterable<Body>, b: Body, ux: number, uz: number, dt: number): [number, number] {
  let x = ux;
  let z = uz;
  for (const o of others) {
    if (o === b || !o.aloft || o.id === b.other) continue;
    const dx = b.x - o.x;
    const dz = b.z - o.z;
    const d = Math.hypot(dx, dz);
    if (d >= SHY.reach) continue;
    const near = 1 - d / SHY.reach;
    const push = near * near * 5;
    // Dead level with it and right on top of it, there is no way that is away: its own side will do.
    const ax = d > 0.01 ? dx / d : Math.cos(b.tier * 9);
    const az = d > 0.01 ? dz / d : Math.sin(b.tier * 9);
    x += ax * push;
    z += az * push;
    const gap = b.alt - o.alt;
    if (Math.abs(gap) < SHY.height) b.alt += (gap === 0 ? Math.sign(b.tier) : Math.sign(gap)) * near * 1.4 * dt;
  }
  b.alt = Math.min(HEIGHTS[1], Math.max(HEIGHTS[0], b.alt));
  const n = Math.hypot(x, z) || 1;
  return [x / n, z / n];
}

/** How close the nearest other one in the air is. */
export function nearest(others: Iterable<Body>, b: Body): number {
  let least = 9;
  for (const o of others) if (o !== b && o.aloft) least = Math.min(least, Math.hypot(o.x - b.x, o.z - b.z));
  return least;
}

/** It does not stop dead: it drifts on a little as its speed runs out. */
export function drift(b: Body, dt: number): void {
  b.vel *= Math.exp(-dt * 6);
  if (b.vel <= 0.02) return;
  b.x += Math.sin(b.heading) * b.vel * dt;
  b.z += Math.cos(b.heading) * b.vel * dt;
}

/**
 * What one on the wing does next. The air is its own: it heads for wherever is clearest of the others, and on
 * the way it veers off from any that come near (`shy`). A long sweep across the room, a few places strung together without stopping, a lazy circle, a hang in
 * one place. Now and then two chase. Nobody flies in a line behind another.
 */
export function soar(life: { bodies: Map<string, Body>; t: number; rand: () => number; areas: Areas }, b: Body): void {
  const all = [...life.bodies.values()];
  const others = all.filter((o) => o !== b && o.flies && !o.egg);
  if (b.tired > b.naps && mayNap(all, life.areas)) {
    Object.assign(b, { mode: "nap", until: life.t + 26 + life.rand() * 22, since: life.t, speed: WALK, there: false, through: false, loop: 0 });
    return;
  }
  // Each has a pace of its own.
  const pace = RUN * (0.62 + own(b.id, 4) * 0.4);
  if (b.loop > 0) {
    // Round the circle it is on, a stretch at a time, rising or sinking as it goes.
    b.loop--;
    b.turn += b.dir * 0.95;
    const p = inSky(life.areas, b.cx + Math.sin(b.turn) * b.wide, b.cz + Math.cos(b.turn) * b.wide);
    Object.assign(b, { tx: p.x, tz: p.z, alt: Math.min(HEIGHTS[1], Math.max(HEIGHTS[0], b.alt + b.dir * b.tier * 0.25)), there: false, through: b.loop > 0, next: life.t + (b.loop > 0 ? 0 : 0.6 + life.rand() * 1.6), face: null });
    return;
  }
  const r = life.rand();
  const free = others.filter((o) => o.mode === "wander");
  if (r < 0.07 && free.length) {
    const o = free[Math.floor(life.rand() * free.length)]!;
    const until = life.t + 7 + life.rand() * 6;
    Object.assign(b, { mode: "chase", other: o.id, until, speed: RUN * 1.06, next: life.t + 0.4, there: false, face: null, through: false });
    Object.assign(o, { mode: "flee", other: b.id, until, speed: RUN, next: 0, there: false, face: null, through: false, loop: 0 });
    return;
  }
  // Of a few places it might go, the one furthest from where the others are and where they are heading.
  let best = skySpot(life.areas, life.rand);
  let room = -1;
  for (let i = 0; i < 5; i++) {
    const p = i ? skySpot(life.areas, life.rand) : best;
    const clear = Math.min(9, ...others.map((o) => Math.min(Math.hypot(o.x - p.x, o.z - p.z), Math.hypot(o.tx - p.x, o.tz - p.z))));
    // Far enough to be a flight, not a hop.
    const far = Math.min(1.2, Math.hypot(p.x - b.x, p.z - b.z));
    if (clear + far > room) { room = clear + far; best = p; }
  }
  // And of a few heights, the one furthest from theirs.
  let apart = -1;
  for (let i = 0; i < 4; i++) {
    const alt = HEIGHTS[0] + life.rand() * (HEIGHTS[1] - HEIGHTS[0]);
    const gap = Math.min(9, ...others.map((o) => Math.abs(o.alt - alt)));
    if (gap > apart) { apart = gap; best = { ...best, alt }; }
  }
  if (r < 0.3) {
    // A circle about that place, one way or the other.
    b.cx = best.x;
    b.cz = best.z;
    b.wide = 0.45 + life.rand() * 0.5;
    b.dir = life.rand() < 0.5 ? -1 : 1;
    b.turn = Math.atan2(b.x - b.cx, b.z - b.cz);
    b.loop = 5 + Math.floor(life.rand() * 6);
    Object.assign(b, { alt: best.alt, speed: pace * 0.85 });
    return soar(life, b);
  }
  // Most of the time it flies on through to the next place without stopping.
  const on = r < 0.82;
  Object.assign(b, { tx: best.x, tz: best.z, alt: best.alt, speed: pace, there: false, through: on, next: life.t + (on ? 0 : 0.5 + life.rand() * 2), face: null });
}
