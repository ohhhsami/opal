// How the hatchlings on the wing behave, up among the topics: fly in, hang there, show a bubble, move round, go to
// another topic or leave. One state machine for one alone, two talking, a group, those chasing each other round a
// topic, and whoever carries a new thing in. Most are figures, the drawn bodies of every kind; one in six is one of
// the ten or a Monster (plan/38-figure-look.md). Any of them can be spoken to: then the whole party stops where it is
// until the talk is over (plan/51-personality.md).
import * as THREE from "three";
import { PERSON, accent, clamp, ease, hash } from "./config.ts";
import type { Ctx, Figure } from "./ctx.ts";
import { castOf } from "./creatures.ts";
import type { IconName } from "./icon-paths.ts";
import { PRETEND, makeBubble, type OwnBubble } from "./bubbles.ts";

export type Kind = "solo" | "pair" | "group" | "chasePair" | "chaseGroup" | "carrier";
export type Place = { id: string; at: THREE.Vector3 };
type Reason = "spawn" | "orbit" | "retarget" | "exit";
/** A figure as figure.ts makes it: it can also be put somewhere at once. */
type Placed = Figure & { place?: (at: THREE.Vector3, face?: number) => void };
type Actor = { seed: string; look: string; figure: Placed; bubble: OwnBubble; pos: THREE.Vector3; to: THREE.Vector3; speed: number; opacity: number; want: number; wave: number };
/** Running back and forth along an arc round a topic: the first leads, the rest follow a little behind and further out. */
type Chase = { radius: number; gap: number; min: number; max: number; lead: number; direction: number; turn: number; offsets: number[]; wave: number; waveSpeed: number; y: number };

export type Routine = {
  kind: Kind;
  phase: "idle" | "move" | "pause" | "bubble" | "chase" | "cooldown" | "done";
  members: Actor[];
  slots: THREE.Vector3[];
  /** The topic they are at, and where it is. */
  tag: string | null;
  anchor: THREE.Vector3;
  reason: Reason;
  loops: number; turns: number; turn: number; pause: number; cooldown: number;
  /** False once nothing wants them any more: they leave and are not made again. */
  wanted: boolean;
  chase: Chase | null;
  /** What a carrier says, and in which colour. */
  carried: { key: string; text: string; label: string; accent: string } | null;
  /** While one of them is being spoken to: which one, and the point it faces. Nothing moves on. */
  held: { who: number; to: THREE.Vector3 } | null;
  /** Takes each of them back from those who can be spoken to. */
  offered: (() => void)[];
};

/** What a routine asks of whoever runs it. */
export type Stage = {
  ctx: Ctx;
  layer: THREE.Group;
  /** Where the routine's own place is now. Null when it is no longer anywhere. */
  at(routine: Routine): THREE.Vector3 | null;
  /** Another topic to go to. `walking` is false when they will come in afresh. Null when there is none within reach. */
  next(routine: Routine, walking: boolean): Place | null;
};

const THINKING: IconName[] = ["think", "idea"];
const TWO: IconName[] = ["dots", "smile", "meh", "laugh", "unsure"];
const CALM: IconName[] = ["dots", "smile", "meh", "think", "chat"];
const LOUD: IconName[] = ["laugh", "love", "angry"];
const LOUD_SHARE = 0.28;
const EXIT_CHANCE = 0.3;
/** Units a second, for the pretend people and for a carrier. */
const SPEED: Record<Reason, readonly [number, number]> = { spawn: [17, 16], orbit: [11, 12], retarget: [16, 15], exit: [15, 14] };
const LOOPS: Record<Kind, readonly [number, number]> = { carrier: [1, 3], solo: [1, 4], pair: [1, 3], group: [1, 2], chasePair: [2, 4], chaseGroup: [2, 3] };
/** The fastest a chaser goes to get back to its place behind the leader. */
const CATCH_UP = 34;
const FADE = 8;
const ARRIVED = 0.14;

const between = (lo: number, hi: number): number => lo + Math.random() * (hi - lo);
const whole = (lo: number, hi: number): number => Math.floor(between(lo, hi + 1));
const oneOf = <T>(of: readonly T[]): T => of[Math.floor(Math.random() * of.length)]!;
const chasing = (kind: Kind): boolean => kind === "chasePair" || kind === "chaseGroup";
/** The turn of a figure that looks along a direction on the ground. */
const yawAlong = (x: number, z: number): number => Math.atan2(x, z);
const loopsOf = (kind: Kind): number => whole(...LOOPS[kind]);

export const leaving = (r: Routine): boolean => r.phase === "move" && r.reason === "exit";
export const hidden = (r: Routine): boolean => r.members.every((a) => a.opacity < 0.02);

export function build(stage: Stage, kind: Kind, n: number, carried: Routine["carried"] = null): Routine {
  const count = kind === "solo" || kind === "carrier" ? 1 : kind === "pair" || kind === "chasePair" ? 2 : kind === "chaseGroup" ? 4 : oneOf([3, 4]);
  const members = Array.from({ length: count }, (_, i): Actor => {
    const seed = `${kind}-${n}-${i}`;
    // Which creature, and whether fully grown or a year behind: both follow from who it is, and no two of a party match.
    const look = castOf(hash(`${kind}-${n}`), i);
    const figure: Placed = stage.ctx.use.figures.make(seed, { scale: carried ? PERSON.carrier : PERSON.visitor, look, stage: hash(seed) % 3 === 0 ? 3 : 4 });
    figure.fade(0);
    stage.layer.add(figure.group);
    const bubble = makeBubble(stage.ctx, accent(`${seed}-bubble`, 1), PRETEND, 12.2 + Math.random() * 0.8);
    return { seed, look, figure, bubble, pos: new THREE.Vector3(), to: new THREE.Vector3(), speed: 12, opacity: 0, want: 0, wave: Math.random() * Math.PI * 2 };
  });
  const r: Routine = { kind, phase: "idle", members, slots: [], tag: null, anchor: new THREE.Vector3(), reason: "spawn", loops: 0, turns: 0, turn: 0, pause: 0, cooldown: 0, wanted: true, chase: null, carried, held: null, offered: [] };
  r.offered = members.map((a, who) => stage.ctx.use.sims.add({
    id: a.seed, ref: a.look, mesh: a.figure.group,
    shown: () => a.opacity > 0.5 && a.figure.seen() > 0.5 && !leaving(r),
    at: (out) => (a.opacity > 0.5 && !leaving(r) ? out.copy(a.pos) : null),
    head: (out) => a.figure.crown(out),
    hold(to) {
      r.held = to ? { who, to } : null;
      if (to) for (const other of r.members) other.bubble.hide();
    },
  }));
  return r;
}

export function dispose(r: Routine): void {
  for (const back of r.offered) back();
  for (const a of r.members) {
    a.bubble.dispose();
    a.figure.dispose();
    a.figure.group.parent?.remove(a.figure.group);
  }
}

function newChase(r: Routine): Chase {
  const two = r.kind === "chasePair";
  const gap = two ? between(0.6, 0.8) : between(0.44, 0.56);
  const behind = gap * Math.max(0, r.members.length - 1);
  const span = Math.max(behind * 2 + (two ? 0.85 : 1.05), two ? between(2.15, 2.8) : between(3.15, 4.15));
  const middle = between(0, Math.PI * 2);
  const min = middle - span / 2 + behind;
  const max = middle + span / 2 - behind;
  return {
    radius: two ? between(15, 18) : between(17, 21), gap, min, max, lead: clamp(between(min, max), min, max),
    direction: Math.random() < 0.5 ? 1 : -1,
    turn: two ? between(0.7, 0.95) : between(0.75, 1),
    offsets: two ? [0, 0.4] : [0, 0.25, 0.6, 0.95],
    wave: two ? between(1.2, 1.7) : between(1.45, 2.05),
    waveSpeed: two ? between(1.8, 2.35) : between(2.1, 2.75),
    y: r.anchor.y,
  };
}

/** Where each chaser is along the arc. With a time, they also rise and fall. */
function chasePlaces(r: Routine, t: number | null): THREE.Vector3[] {
  const c = r.chase;
  if (!c) return [];
  return r.members.map((a, i) => {
    const angle = c.lead - c.direction * c.gap * i;
    const radius = c.radius + (c.offsets[i] ?? c.offsets[c.offsets.length - 1] ?? 0);
    const rise = t === null ? 0 : Math.sin(t * c.waveSpeed + a.wave) * c.wave;
    return new THREE.Vector3(r.anchor.x + Math.cos(angle) * radius, c.y + rise, r.anchor.z + Math.sin(angle) * radius);
  });
}

/** Where each stands round the topic: one anywhere, two side by side, a group in a ring. */
function standing(r: Routine): THREE.Vector3[] {
  const radius = between(13.5, 17);
  const from = between(0, Math.PI * 2);
  const at = (angle: number): THREE.Vector3 => new THREE.Vector3(r.anchor.x + Math.cos(angle) * radius, r.anchor.y, r.anchor.z + Math.sin(angle) * radius);
  if (r.kind === "solo" || r.kind === "carrier") return [at(from)];
  if (r.kind === "pair") { const spread = between(0.28, 0.42); return [at(from - spread), at(from + spread)]; }
  return r.members.map((_, i) => at(from + (i * Math.PI * 2) / r.members.length));
}

/** The way out from the topic past a slot, on the ground. */
function outward(anchor: THREE.Vector3, slot: THREE.Vector3, spare: number): THREE.Vector3 {
  const out = slot.clone().sub(anchor).setY(0);
  return out.lengthSq() < 1e-6 ? out.set(Math.cos(spare), 0, Math.sin(spare)) : out.normalize();
}

function move(r: Routine, stage: Stage, to: Place | null, reason: Reason): void {
  if (to) { r.tag = to.id; r.anchor.copy(to.at); }
  const exit = reason === "exit";
  const carrier = r.kind === "carrier";
  if (chasing(r.kind) && !exit) r.chase = newChase(r);
  r.slots = chasing(r.kind) ? chasePlaces(r, null) : standing(r);
  r.phase = "move";
  r.reason = reason;
  r.pause = r.turns = r.turn = 0;
  r.members.forEach((a, i) => {
    const slot = r.slots[i] ?? r.slots[0] ?? a.pos.clone();
    if (reason === "spawn") {
      // They come in from further out and from below, as if up from a plaza.
      a.pos.copy(slot).addScaledVector(outward(r.anchor, slot, i), carrier ? between(30, 40) : between(24, 36));
      a.pos.y = Math.max(4, a.pos.y - between(8, 18));
      a.opacity = 0;
      a.figure.fade(0);
      // Put there, looking the way it will come in, so the jump is not posed as a flight.
      a.figure.place?.(a.pos, yawAlong(slot.x - a.pos.x, slot.z - a.pos.z));
    }
    a.to.copy(slot);
    if (exit) { a.to.addScaledVector(outward(r.anchor, slot, 0), between(24, 34)); a.to.y = Math.max(4, a.to.y - between(6, 14)); }
    a.speed = SPEED[reason][carrier ? 1 : 0];
    a.want = exit ? 0 : 1;
    if (reason !== "spawn" && !exit && a.opacity < 0.02) a.opacity = 1;
  });
}

function rest(r: Routine): void {
  if (chasing(r.kind)) { r.phase = "chase"; return; }
  r.phase = "pause";
  r.pause = r.kind === "carrier" ? between(0.8, 1.2) : r.kind === "group" ? between(1.9, 2.8) : between(0.9, 1.5);
}

function talk(r: Routine): void {
  r.phase = "bubble";
  r.turns = r.kind === "pair" ? whole(2, 5) : r.kind === "group" ? whole(4, 10) : 1;
  r.turn = 0;
}

function orbit(r: Routine, stage: Stage): void {
  r.loops = Math.max(0, r.loops - 1);
  const at = stage.at(r);
  if (at) r.anchor.copy(at);
  move(r, stage, null, "orbit");
}

export function retarget(r: Routine, stage: Stage): void {
  if (r.held) return;
  const to = stage.next(r, true);
  if (!to) return leave(r, stage);
  move(r, stage, to, "retarget");
  r.loops = loopsOf(r.kind);
}

export function leave(r: Routine, stage: Stage): void {
  // Not while one of them is being spoken to: whoever wants them gone asks again.
  if (r.held) return;
  for (const a of r.members) a.bubble.hide();
  move(r, stage, null, "exit");
}

function start(r: Routine, stage: Stage): void {
  const to = r.kind === "carrier" ? (r.tag ? { id: r.tag, at: r.anchor } : null) : stage.next(r, false);
  if (!to) return;
  r.loops = loopsOf(r.kind);
  move(r, stage, to, "spawn");
}

/** One of them shows a bubble: a thought alone, a face in company, the thing's title from a carrier. */
function say(r: Routine, who: number): void {
  const a = r.members[who]!;
  const tint = (icon: IconName): string => accent(`${a.seed}-bubble-${icon}`, 1);
  if (r.carried) {
    a.bubble.show({ text: r.carried.text, label: r.carried.label }, clamp(1.8 + r.carried.text.length / 72, 1.8, 4.4), { accent: r.carried.accent });
  } else if (r.kind === "solo") {
    const icon = oneOf(THINKING);
    a.bubble.show({ icon, thought: true }, between(1.2, 1.6), { accent: tint(icon) });
  } else if (r.kind === "pair") {
    const icon = oneOf(TWO);
    a.bubble.show({ icon }, between(0.9, 1.35), { bounce: LOUD.includes(icon), accent: tint(icon) });
  } else {
    const loud = Math.random() < LOUD_SHARE;
    const icon = oneOf(loud ? LOUD : CALM);
    a.bubble.show({ icon }, between(1, 1.5), { bounce: loud, accent: tint(icon) });
  }
}

/** Which way each looks when standing: one at the topic, two at each other, a group at its middle, chasers along the arc. */
function facings(r: Routine): number[] {
  const c = r.chase;
  if (chasing(r.kind) && c) {
    return r.members.map((_, i) => {
      const angle = c.lead - c.direction * c.gap * i;
      return yawAlong(-Math.sin(angle) * c.direction, Math.cos(angle) * c.direction);
    });
  }
  const to = r.kind === "pair" && r.members.length === 2 ? null
    : r.kind === "group" ? r.members.reduce((sum, a) => sum.add(a.pos), new THREE.Vector3()).multiplyScalar(1 / r.members.length)
    : r.anchor;
  return r.members.map((a, i) => {
    const at = to ?? r.members[1 - i]!.pos;
    return yawAlong(at.x - a.pos.x, at.z - a.pos.z);
  });
}

/** Moves and draws everyone in a routine for this frame. */
export function motion(r: Routine, dt: number, t: number): void {
  const held = r.held;
  const face = facings(r);
  const run = !held && r.phase === "chase" ? chasePlaces(r, t) : [];
  r.members.forEach((a, i) => {
    const place = run[i];
    const left = a.pos.distanceTo(a.to);
    // Spoken to, everyone stays where they are. A chaser keeps its place on the arc: when the leader turns round,
    // its place is suddenly on the other side, and it races there.
    if (held) { /* in the air, as it was */ }
    else if (place) a.pos.lerp(place, Math.min(1, (dt * CATCH_UP) / Math.max(a.pos.distanceTo(place), 1e-6)));
    else if (left > 0.001) a.pos.lerp(a.to, Math.min(1, (dt * a.speed) / left));
    else a.pos.copy(a.to);
    a.opacity += (a.want - a.opacity) * ease(dt, FADE);
    if (Math.abs(a.opacity - a.want) < 0.004) a.opacity = a.want;
    a.figure.fade(a.opacity);
    // On the move a figure looks where it goes. Standing, it is told where to look.
    const still = !!held || (!place && left <= 0.001);
    // The one spoken to turns to the person; the others keep looking where they were.
    const turned = !held ? face[i] ?? null : i === held.who ? yawAlong(held.to.x - a.pos.x, held.to.z - a.pos.z) : null;
    a.figure.step(a.pos, dt, t, { maxSpeed: place ? 26 : a.speed * 1.5, bob: place ? 0.15 : 0.4, ...(still ? { face: turned } : {}) });
    a.bubble.step(a.pos, dt, t, a.opacity * a.figure.seen());
  });
}

/** Takes a routine one frame further through what it does. */
export function advance(r: Routine, stage: Stage, dt: number): void {
  if (r.held) return;
  if (r.phase === "idle") return start(r, stage);
  if (r.phase === "move") {
    if (!r.members.every((a) => a.pos.distanceTo(a.to) < ARRIVED)) return;
    if (r.reason !== "exit") return rest(r);
    if (!hidden(r)) return;
    // Two and a group are made anew each time. Someone alone and the chasers come back after a breath.
    if (!r.wanted || r.kind === "pair" || r.kind === "group" || r.kind === "carrier") { r.phase = "done"; return; }
    r.phase = "cooldown";
    r.cooldown = between(0.6, 1.4);
    return;
  }
  if (r.phase === "pause") {
    r.pause -= dt;
    if (r.pause <= 0) talk(r);
    return;
  }
  if (r.phase === "chase") {
    const c = r.chase;
    if (!c) return retarget(r, stage);
    c.lead += c.direction * c.turn * dt;
    if (!(c.direction > 0 ? c.lead >= c.max : c.lead <= c.min)) return;
    c.lead = clamp(c.lead, c.min, c.max);
    r.loops = Math.max(0, r.loops - 1);
    if (r.loops > 0) { c.direction *= -1; return; }
    return Math.random() < EXIT_CHANCE ? leave(r, stage) : retarget(r, stage);
  }
  if (r.phase === "bubble") {
    if (r.members.some((a) => a.bubble.showing())) return;
    if (r.turns > 0) {
      say(r, r.kind === "pair" ? r.turn % 2 : r.kind === "group" ? r.turn % r.members.length : 0);
      r.turns -= 1;
      r.turn += 1;
      return;
    }
    if (r.loops > 0) return orbit(r, stage);
    // A carrier has said it a few times and goes. The others go one time in three, and otherwise find another topic.
    if (r.kind === "carrier" || Math.random() < EXIT_CHANCE) return leave(r, stage);
    return retarget(r, stage);
  }
  if (r.phase === "cooldown") {
    r.cooldown -= dt;
    if (r.cooldown <= 0) r.phase = "idle";
  }
}
