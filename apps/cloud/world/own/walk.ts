// Being in a body (plan/36-own-worlds.md): running, jumping, standing on things, bumping into them, being carried by
// a platform. All of it is worked out on the page that owns the body, and nothing corrects it afterwards. Pure: a
// body, what is round it, what the keys ask for and how much time passed.
//
// The order of one step matters and is kept as it is: gather speed, ride the platform, find the ground, start a
// jump, move sideways against what stops it, rise or fall, find the ground again, remember the platform.
import { BLOCK, type OwnScene } from "@egg/schema/own-world";
import { reachOf, rowsOf, slide, supportOf, type Solid } from "./collide.ts";
import { solidSize, v3, type Box, type V3 } from "./model.ts";
import { moveOf, offsetOf } from "./motion.ts";

export const TUNE = {
  walk: 4.317 * BLOCK, sprint: 5.612 * BLOCK, gather: 26, slow: 22, air: 0.72,
  /** A jump reaches a block and a quarter. */
  jump: 1.25 * BLOCK,
  /** The scene's gravity is written for a block a metre wide: in units it is this many times as much. */
  gravity: BLOCK,
  /** A press of jump counts for this long, so one just before landing still jumps; and a jump lasts at least this long. */
  pulseMs: 220, holdMs: 220,
  /** How far outside a platform's edge a rider still counts as on it. */
  carryAside: 0.14,
} as const;

export const gravityOf = (written: number): number => Math.abs(Number.isFinite(written) ? written : 9.8) * TUNE.gravity;
/** How near a top face must be to hold a body that is in the air, and one that was standing. */
export const airReach = (halfY: number, platformHalfY = 0): number => Math.max(0.24, Math.min(1.25, Math.max(halfY * 0.28, platformHalfY * 0.5)));
export const groundReach = (halfY: number, platformHalfY = 0): number => Math.max(0.24, Math.min(Math.max(4.5, halfY), Math.max(airReach(halfY, platformHalfY), halfY * 0.75, platformHalfY)));
/** A falling jump lands only this near to real contact. */
export const landReach = (speed: number, dt: number): number => Math.min(0.22, Math.max(0.05, Math.abs(speed) * dt + 0.02));

/** A thing a body meets: it may stop it sideways, hold it up, and carry whoever stands on it. `home` is where it was written. */
export type Ground = Solid & { id: string; home: V3; stops: boolean; holds: boolean; carries: boolean; rows: number[] | null; reach: V3 };
export type Around = { all: Ground[]; stops: Ground[]; holds: Ground[]; byId: Map<string, Ground>; gravity: number; canJump: boolean; floor: number; box: Box | null };

function ground(id: string, at: V3, size: V3, turn: V3, stops: boolean, carries: boolean): Ground {
  const rows = rowsOf(turn);
  return { id, at: { ...at }, home: at, size, turn, rows, reach: reachOf(size, turn, rows), stops, holds: true, carries };
}

/**
 * What a scene gives a body to meet. A block always stops and holds. A solid shape stops and holds. A shape that
 * carries only holds: it is stood on and walked up, never bumped into. Everything else, and anything hidden, is air.
 */
export function aroundOf(scene: OwnScene, shared: ReadonlyMap<string, unknown>, box: Box | null, canJump: boolean): Around {
  const shown = (id: string, hidden: boolean): boolean => { const v = shared.get(`vis:${id}`); return typeof v === "boolean" ? v : !hidden; };
  const none = { x: 0, y: 0, z: 0 };
  const all: Ground[] = [];
  for (const b of scene.blocks) if (shown(b.id, b.hidden)) all.push(ground(b.id, v3(b.at), v3(b.size), none, true, false));
  for (const s of scene.shapes) {
    if (!shown(s.id, s.hidden) || (!s.solid && !s.carries)) continue;
    all.push(ground(s.id, v3(s.at), solidSize(s), s.facing === "fixed" ? v3(s.turn) : none, !s.carries, s.carries));
  }
  return { all, stops: all.filter((g) => g.stops), holds: all, byId: new Map(all.map((g) => [g.id, g])), gravity: gravityOf(scene.settings.gravity), canJump, floor: 0, box };
}

/** Puts every platform where the world's clock says it is. */
export function settle(around: Around, shared: ReadonlyMap<string, unknown>, now: number): void {
  for (const [key, value] of shared) {
    if (!key.startsWith("move:")) continue;
    const g = around.byId.get(key.slice(5));
    if (!g) continue;
    const off = offsetOf(moveOf(value), now);
    g.at.x = g.home.x + off.x;
    g.at.y = g.home.y + off.y;
    g.at.z = g.home.z + off.z;
  }
}

/** A body: its middle, its speed, and what it remembers from the last step. */
export type Walker = {
  at: V3; vel: V3; size: V3;
  /** Where its middle is when it stands: the ground it last stood on. Not a number while it falls. */
  groundY: number; onGround: boolean;
  /** A jump: until when it lasts at least, how far above the ground it left it is, and how fast it rises. */
  jumpUntil: number; jumpUp: number; jumpVel: number;
  /** The press of jump last answered. */
  jumped: number;
  /** The platform it stands on: where the platform was, and where the body is from it. */
  carry: { id: string; at: V3; offset: V3 } | null;
};
/** What the keys ask for: a way to go on the ground (length 1 or 0), running, and when jump was last pressed. */
export type Intent = { x: number; z: number; sprint: boolean; jumpAt: number };

export function newWalker(at: V3, size: V3): Walker {
  return { at: { ...at }, vel: { x: 0, y: 0, z: 0 }, size, groundY: NaN, onGround: false, jumpUntil: 0, jumpUp: 0, jumpVel: 0, jumped: 0, carry: null };
}

const jumping = (w: Walker, now: number): boolean => w.jumpUntil > now || w.jumpUp > 0.0001 || w.jumpVel > 0.0001;
const endJump = (w: Walker): void => { w.jumpUntil = 0; w.jumpUp = 0; w.jumpVel = 0; };
type Held = { has: boolean; groundY: number; solid: Ground | null };
const NOTHING: Held = { has: false, groundY: NaN, solid: null };
function land(w: Walker, on: Held): void {
  w.groundY = w.at.y = on.groundY;
  w.vel.y = 0;
  w.onGround = true;
}

/** What holds the body up between two heights: a top face near its feet, else the platform it was riding, else the floor. */
function heldBy(w: Walker, start: V3, around: Around): Held {
  const half = w.size.y / 2;
  const reach = w.onGround ? groundReach(half) : airReach(half);
  const feetA = start.y - half, feetB = w.at.y - half;
  const floor = around.floor >= Math.min(feetA, feetB) - reach && around.floor <= Math.max(feetA, feetB) + reach;
  const found = supportOf(start, w.at, w.size, around.holds, reach);
  if (found.has && !(floor && around.floor > found.top)) return { has: true, groundY: found.groundY, solid: found.solid };
  if (w.carry) {
    const p = around.byId.get(w.carry.id);
    const o = w.carry.offset;
    if (p?.carries && Math.abs(o.x) <= p.reach.x + w.size.x / 2 + TUNE.carryAside && Math.abs(o.z) <= p.reach.z + w.size.z / 2 + TUNE.carryAside) return { has: true, groundY: p.at.y + o.y, solid: p };
  }
  return floor ? { has: true, groundY: around.floor + half, solid: null } : NOTHING;
}

/** A rider goes where its platform went. */
function ride(w: Walker, around: Around): void {
  if (!w.carry) return;
  const p = around.byId.get(w.carry.id);
  if (!p?.carries) { w.carry = null; return; }
  w.at.x = p.at.x + w.carry.offset.x;
  w.at.y = p.at.y + w.carry.offset.y;
  w.at.z = p.at.z + w.carry.offset.z;
  w.groundY = w.at.y;
}

/** One step of a body. `now` is in ms, on the same clock as `intent.jumpAt`. */
export function stepWalker(w: Walker, intent: Intent, around: Around, dt: number, now: number): void {
  if (!(dt > 0)) return;
  const step = Math.min(dt, 0.05);
  const half = w.size.y / 2;
  const start = { ...w.at };
  const g = around.gravity;

  const going = Math.hypot(intent.x, intent.z) > 0.000001;
  const speed = intent.sprint ? Math.max(TUNE.sprint, TUNE.walk) : TUNE.walk;
  const blend = Math.min(1, Math.max(0, (going ? TUNE.gather : TUNE.slow) * step * (w.onGround ? 1 : TUNE.air)));
  w.vel.x += ((going ? intent.x * speed : 0) - w.vel.x) * blend;
  w.vel.z += ((going ? intent.z * speed : 0) - w.vel.z) * blend;

  let on: Held = NOTHING;
  if (!jumping(w, now)) {
    ride(w, around);
    on = heldBy(w, start, around);
    if (on.has) land(w, on);
    else w.onGround = false;
  }

  if (intent.jumpAt > w.jumped) {
    if (now - intent.jumpAt > TUNE.pulseMs) w.jumped = intent.jumpAt;
    else if (around.canJump && w.onGround) {
      w.jumped = intent.jumpAt;
      w.onGround = false;
      w.jumpUntil = now + TUNE.holdMs;
      w.jumpVel = Math.sqrt(Math.max(0, g * 2 * TUNE.jump));
      if (w.jumpUp <= 0.0001) w.jumpUp = 0;
    }
  }

  const moved = slide(w.at, { x: w.at.x + w.vel.x * step, y: w.at.y, z: w.at.z + w.vel.z * step }, w.size, around.stops).at;
  w.at.x = moved.x;
  w.at.z = moved.z;
  if (around.box) {
    w.at.x = Math.min(around.box.maxX - w.size.x / 2, Math.max(around.box.minX + w.size.x / 2, w.at.x));
    w.at.z = Math.min(around.box.maxZ - w.size.z / 2, Math.max(around.box.minZ + w.size.z / 2, w.at.z));
  }

  if (jumping(w, now)) {
    w.jumpVel -= g * step;
    w.jumpUp = Math.max(0, w.jumpUp + w.jumpVel * step);
    if (now >= w.jumpUntil && w.jumpUp <= 0.0001 && w.jumpVel <= 0) endJump(w);
  }
  if (jumping(w, now)) {
    w.at.y = (Number.isFinite(w.groundY) ? w.groundY : start.y) + w.jumpUp;
    w.vel.y = w.jumpVel;
    w.onGround = false;
    on = NOTHING;
    // Coming down, it lands on whatever it meets, and only when it is all but touching it.
    if (w.jumpVel <= 0) {
      const under = heldBy(w, start, around);
      if (under.has && w.at.y - under.groundY <= landReach(w.jumpVel, step)) { land(w, under); endJump(w); on = under; }
    }
  } else {
    on = heldBy(w, start, around);
    if (on.has) land(w, on);
    else {
      // Nothing under it: it falls from where it is, and lands on what it passes.
      w.vel.y = (w.onGround ? Math.min(0, w.vel.y) : w.vel.y) - g * step;
      w.groundY = NaN;
      const before = { ...w.at };
      w.at.y += w.vel.y * step;
      on = heldBy(w, before, around);
      if (on.has) land(w, on);
      else if (w.at.y - half <= around.floor) { on = { has: true, groundY: around.floor + half, solid: null }; land(w, on); }
      else w.onGround = false;
    }
  }

  const platform = !jumping(w, now) && w.onGround && on.solid?.carries ? on.solid : null;
  w.carry = platform ? { id: platform.id, at: { ...platform.at }, offset: { x: w.at.x - platform.at.x, y: w.at.y - platform.at.y, z: w.at.z - platform.at.z } } : null;
}

/** A shove: sideways it adds to the body's speed, upward it throws it into the air. */
export function push(w: Walker, force: V3, now: number): void {
  w.vel.x += force.x;
  w.vel.z += force.z;
  if (force.y > 0) {
    if (!Number.isFinite(w.groundY)) w.groundY = w.at.y - w.jumpUp;
    w.onGround = false;
    w.carry = null;
    w.jumpUntil = now + TUNE.holdMs;
    w.jumpVel = Math.max(w.jumpVel, 0) + force.y;
  }
}
