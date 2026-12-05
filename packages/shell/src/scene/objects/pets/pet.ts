import type { CreatureAnchor, CreatureMove, CreatureRef } from "@egg/schema/creature";
import type { Group, Object3D } from "three/webgpu";
import { Vector3 } from "three/webgpu";
import { LOOK_DEFAULTS } from "@egg/schema";
import type { CreatureLook } from "@egg/schema";
import type { Look } from "../looks/look.ts";
import { wornBy } from "../looks/worn.ts";
import type { Materials } from "../materials.ts";
import { actsOf } from "./act.ts";
import { PLAIN } from "./form.ts";
import { hindLeg } from "./legs.ts";
import { chat, CYCLE, desk, fidget, mix, pad, phone, rest, stride } from "./motion.ts";
import type { Motion } from "./motion.ts";
import { askOf, hasOf, MOVE_SECONDS, seat, styled } from "./moves.ts";
import type { Asked } from "./moves.ts";
import { resolveCreature, sculptCreature } from "./packs.ts";
import { buildRig, HIP } from "./rig.ts";
import type { Rig } from "./rig.ts";

/** How high it flies when nobody says: over everyone's heads. The room's life gives each flight a height of its own. */
const CRUISE = [0, 0, 0, 0.95, 1.15];
/** How long one move takes to give way to the next, in seconds. */
const BLEND = 0.26;

/**
 * `pace` is how fast it is going, 0 to 1, and `walked` how far it has gone in all, which is what moves its legs.
 * `asleep` is 0 awake to 1 fast asleep. `busy` is talking, `working` is writing at the board. `air` is how
 * high a jump has it off the floor, and `turn` how fast it is turning, which one on the wing banks into. `alt` is how high it means to fly.
 */
/**
 * `talk` is set while it sits at a table: 1 on its turn to speak, 0 listening. `gaming` is sat at its TV with the pad.
 * `call` is set while it stands in a phone booth: 1 while its own line goes out, 0 while one comes in.
 */
export type Mood = { busy: boolean; hover: boolean; still: boolean; pace?: number; walked?: number; asleep?: number; down?: boolean; working?: boolean; air?: number; turn?: number; alt?: number; talk?: number; gaming?: boolean; call?: number };
/** `tick` gives back how far off the floor its own gait or its wings have it, for its shadow. */
export type Pet = { group: Group; tick(t: number, mood: Mood): number };
/**
 * A pet that can be asked for a move by name, and has places to hang things from. `play(null)` gives it back to
 * its mood. `once` lets the move run through and then gives it back by itself.
 */
export type Creature = Pet & { anchors: Record<CreatureAnchor, Object3D>; play(move: CreatureMove | null, once?: boolean): void; playing(): CreatureMove | null; height: number; crownHeight: number };

const smooth = (x: number): number => x * x * (3 - 2 * x);
const copy = (m: Motion): Motion => mix(m, m, 0);

/**
 * One hatchling, alive: it breathes, blinks, glances about, fidgets, wags, walks on its own legs in its own
 * gait, writes at the board with a pen, curls up to sleep, and smiles when you point at it. `i` is its stage, 1 (newly hatched) to 4 (soaring).
 * `phase` keeps a room of them out of step. `species` is any reference: one of the ten, a Monster, a figure, or `own:<id>`.
 */
export function makePet(species: CreatureRef, i: number, mats: Materials, phase = 0): Creature {
  const found = resolveCreature(species);
  // Felt, unless its own document asks to be drawn another way.
  const look = wornBy(found.doc);
  const says = found.doc?.look;
  return alive(buildRig(sculptCreature(found, i), i, look && says ? look.materials(mats, says) : mats), phase, look, says, !!found.doc);
}

/**
 * A built body brought to life and dressed in its look. One `written` as a document may be drawn, and may have no
 * mouth: what it does is said to its drawn parts as well (`act.ts`).
 */
export function alive(rig: Rig, phase: number | undefined, look: Look | null | undefined, says: CreatureLook | undefined, written: boolean): Creature {
  const pet = animate(rig, phase);
  if (look && says) look.dress({ group: pet.group, anchors: pet.anchors }, says);
  if (written) {
    rig.drawn = !!look && !!says?.bare;
    rig.acts = actsOf(rig.group, rig.trunk, rig.h, rig.made.form.mouth === undefined ? ((look && says?.line.color) || LOOK_DEFAULTS.ink) : null);
  }
  if (rig.acts) pet.crownHeight = rig.acts.top;
  return pet;
}

/** Brings a built body to life. */
export function animate(rig: Rig, phase = 0): Creature {
  const { made, h, group, float, body, hips, trunk, head, face, tail, arms, feet, wings, pen, padAt, grip, receiver, handOff, padFront } = rig;
  const form = made.form;
  const i = rig.stage;
  const neckAt = form.head?.pivot;
  // What a written creature says of how it moves. One of the ten says nothing and moves as it always has.
  const tune = form.tune ?? PLAIN;
  const own = !!form.tune;
  const gait = form.gait;
  const reach = form.arms.reach ?? [1.5, 0.8];
  const flies = i >= 3;
  // How far out to the side and how far forward the arm already points as it is sculpted, from hanging straight down.
  const along = [form.arms.tip[0] - form.arms.pivot[0], form.arms.tip[1] - form.arms.pivot[1], form.arms.tip[2] - form.arms.pivot[2]] as const;
  const restOut = Math.max(0, Math.atan2(along[0], -along[1]));
  const restSwing = Math.max(0, Math.atan2(along[2], Math.hypot(along[0], along[1])));
  // One written with legs under it: how long they are, and how far its trunk has to come down to be on the floor.
  if (own && made.foot && !made.body.boundingBox) made.body.computeBoundingBox();
  const drop = own && made.foot ? Math.max(0, made.body.boundingBox!.min.y - 0.02) : 0;
  const has = hasOf(gait, !!made.arm, !!made.foot, restOut, restSwing, own && made.foot ? form.feet.pivot[1] : 0, drop);
  const sitting = seat(has);
  const hand = new Vector3();
  let happy = 0;
  let landed = flies ? 0 : 1;
  let glance = 0;
  let last = -1;
  let phase0 = 0;
  let gone = 0;
  let work = 0;
  let chatting = 0;
  let gaming = 0;
  let calling = 0;
  let bank = 0;
  let beat = 0;
  let height = 0;
  let soar = 0;
  let grin = false;
  let climb = 0;
  // A move asked for by name: which, since when, and the pose it is taking over from.
  let move: CreatureMove | null = null;
  let once = false;
  let began = -1;
  let from: Motion | null = null;
  let fade = 1;
  let shown = rest();
  let going = 0;
  let strolled = 0;
  let doze = 0;
  let sat = 0;
  let trail = 0;

  const play = (next: CreatureMove | null, justOnce = false) => {
    if (next === move && justOnce === once) return;
    from = copy(shown);
    fade = 0;
    move = next;
    once = justOnce;
    began = -1;
  };

  const tick = (time: number, mood: Mood) => {
    const t = mood.still ? 0 : (time + phase) * tune.speed;
    const dt = last < 0 || mood.still ? 1 : Math.min(0.1, Math.max(0, time - last));
    last = time;
    const ease = mood.still ? 1 : 1 - Math.exp(-dt * 12);

    let asked: Asked | null = null;
    if (move && !mood.still) {
      if (began < 0) began = time;
      if (once && (time - began) * tune.speed >= (MOVE_SECONDS[move] ?? Infinity)) play(null);
      else asked = askOf(move, time - began, has, reach, tune);
    }
    going += ((asked?.pace ?? 0) - going) * ease * 0.3;
    if (going > 0.002) strolled += dt * (0.55 + 0.7 * going) * Math.min(1, going * 4);
    doze += ((asked?.asleep ? 1 : 0) - doze) * (mood.still ? 1 : 1 - Math.exp(-dt * 2.4));
    sat += ((asked?.down ? 1 : 0) - sat) * ease * 0.3;

    const pace = mood.still ? 0 : Math.max(mood.pace ?? 0, going);
    const sleep = Math.max(mood.asleep ?? 0, doze);
    const awake = 1 - sleep;
    const working = !!mood.working && !mood.still;

    // Its legs go as far as it has gone: a cycle of its gait for each stretch of floor, longer at a run.
    const walked = (mood.walked ?? 0) + strolled;
    const length = ((CYCLE[gait][0] + (CYCLE[gait][1] - CYCLE[gait][0]) * pace) * (h / 0.6)) / tune.speed;
    if (walked > gone) phase0 += ((walked - gone) / length) * Math.PI * 2;
    gone = walked;

    // On the wing it lies forward into the air, more the faster it goes, and its feet trail behind. One with
    // no wings goes the same way without them.
    const aloft = flies || !!asked?.fly || landed < 0.999;
    const fly = aloft && !mood.still ? 1 - landed * landed * (3 - 2 * landed) : 0;
    const glide = fly * Math.min(1, pace * 1.25);
    soar += (glide - soar) * ease * 0.3;
    bank += (Math.max(-0.55, Math.min(0.55, -(mood.turn ?? 0) * 0.2)) * fly - bank) * ease * 0.3;
    const gaitPose = stride(gait, phase0, pace);
    let m = mix(rest(), own ? styled(gaitPose, tune, has.fours) : gaitPose, 1 - fly);
    // One with no neck leans only as far as still shows its face.
    // Climbing it noses up, sinking it noses down.
    m.pitch += soar * (neckAt ? 1 : 0.3) - 0.08 * fly * (1 - soar) - Math.max(-0.35, Math.min(0.35, climb * 0.7)) * fly;
    m.nod -= soar * 0.8;
    m.roll += bank;
    m.arms.forEach((a) => (a.swing += soar * (gait === "waddle" ? 0 : 0.35)));
    m.feet.forEach((f) => {
      f.fore -= 0.13 * soar;
      f.lift += 0.05 * soar;
    });
    work += ((working ? 1 : 0) - work) * ease * 0.4;
    if (work > 0.002) m = mix(m, desk(t, reach), work);
    // At a table it talks with its hands on its turn and listens on the others'. At its TV it plays.
    chatting += ((mood.talk !== undefined && !mood.still ? 1 : 0) - chatting) * ease * 0.4;
    if (chatting > 0.002) m = mix(m, chat(t, mood.talk ?? 0, reach), chatting);
    gaming += ((mood.gaming && !mood.still ? 1 : 0) - gaming) * ease * 0.4;
    if (gaming > 0.002) m = mix(m, pad(t, reach), gaming);
    // In a phone booth, the receiver to its ear.
    calling += ((mood.call !== undefined && !mood.still ? 1 : 0) - calling) * ease * 0.4;
    if (calling > 0.002) m = mix(m, phone(t, mood.call ?? 0, gait), calling);
    // Standing about, something small every few seconds.
    const u = (t % 7.3) / 1.7;
    if (!mood.still && !move && fade >= 1 && u < 1 && pace < 0.05 && sleep < 0.1 && !mood.busy && work < 0.01 && chatting < 0.01 && gaming < 0.01 && calling < 0.01 && landed > 0.9) m = mix(m, fidget(gait, u, t), 1);
    const bounce = mood.busy && !mood.still ? Math.abs(Math.sin(t * 5.2)) : 0;
    // Thrown up by a jump or the pad, its arms fly up and its feet hang.
    const up = mood.still ? 0 : Math.min(1, (mood.air ?? 0) * 5) * awake;
    m.arms.forEach((a, k) => {
      if (gait === "waddle") a.out += up * 1.1;
      else a.swing += up * 1.2 + (k === 0 ? bounce : 1 - bounce) * (mood.busy ? 0.5 : 0);
    });
    m.feet.forEach((f) => (f.fore -= up * 0.04));
    // One that stands on four legs lies down to sleep: its belly on the floor and its legs out in front and behind.
    if (gait === "amble" && sleep > 0.001) {
      const belly = Math.max(0, Math.min(form.arms.pivot[1], form.feet.pivot[1]) - 0.1);
      m.rise -= belly * sleep;
      m.arms.forEach((a) => (a.swing += 1.35 * sleep));
      m.feet.forEach((f) => (f.fore -= 0.12 * sleep));
    }

    // One on long legs sits down to sleep, as it sits.
    if (drop > 0.12 && !has.fours && sleep > 0.001) {
      m.rise -= sitting.down * sleep;
      m.feet.forEach((f) => (f.fore += sitting.fore * sleep));
    }

    // A move asked for by name goes over all that: the whole body, or only its arms and its face. It comes in
    // from whatever pose it found and goes out the same way, so one move can follow another at any moment.
    if (!mood.still && (from || asked?.pose)) {
      let to = m;
      if (asked?.pose) {
        const pose = styled(asked.pose, tune, has.fours, true, !has.arms);
        to = asked.whole ? pose : { ...m, arms: pose.arms, glad: pose.glad, say: pose.say, nod: m.nod + pose.nod, roll: m.roll + pose.roll, yaw: m.yaw + pose.yaw };
      }
      fade = Math.min(1, fade + dt / BLEND);
      m = from && fade < 1 ? mix(from, to, smooth(fade)) : to;
      if (fade >= 1 && !move) from = null;
    }
    shown = m;

    // Running flat out it grins, and keeps grinning until it has slowed right down, so the grin never flickers.
    grin = fly < 0.5 && pace > (grin ? 0.45 : 0.8);
    const pleased = sleep < 0.3 && (mood.hover || bounce > 0.75 || m.glad > 0.5 || grin);
    happy += ((pleased ? 1 : 0) - happy) * ease;

    // Asleep it breathes slow and deep, sunk into itself. A hard thing hardly breathes at all.
    const soft = own ? 0.3 + 0.7 * Math.min(1, tune.squash) : 1;
    const breath = mood.still ? 0 : Math.sin(t * (2.3 - 1.3 * sleep)) * (1 + 1.6 * sleep) * soft;
    // A drawn figure has no legs to fold: sat down it is shorter and wider, and asleep it lies on its side (`act.ts`).
    const squat = rig.drawn ? 0.3 * sat * awake : 0;
    const stretch = (1 + breath * 0.02 + m.stretch + (bounce - 0.5) * 0.05 * (mood.busy ? 1 : 0)) * (1 - 0.2 * sleep * soft) * (1 - squat);
    const wide = (2 - stretch) ** 0.5;
    body.scale.set(h * wide, h * stretch, h * wide);
    // Head tilting from side to side, a wiggle when you point at it, a lean into a run, a slump in sleep.
    const idle = awake * (1 - Math.min(1, pace * 3)) * (1 - work) * (1 - gaming) * (1 - calling) * tune.sway;
    hips.rotation.z = mood.still ? 0.1 * sleep : (Math.sin(t * 0.65) * 0.05 * idle + (mood.hover ? Math.sin(t * 13) * 0.05 : 0)) * awake + 0.1 * sleep + m.roll;
    hips.rotation.x = m.pitch + sleep * 0.1 + tune.lean * awake * (1 - fly);
    hips.position.y = HIP + m.rise;
    body.rotation.y = mood.still ? 0 : Math.sin(t * 0.4) * 0.14 * idle + m.yaw + m.spin;
    const lift = m.y * h + bounce * 0.05;
    body.position.y = lift;

    // Only one with a neck can tip its head: for the rest the face is part of the body and stays on it.
    head.rotation.x = neckAt ? m.nod * awake : 0;
    arms.forEach((a, k) => a.rotation.set(-m.arms[k]!.swing * awake, 0, m.arms[k]!.out * (k === 0 ? 1 : -1) * awake));
    // Each hind leg hangs from a hip on the trunk, so it never comes away from the body; up on all fours that hip
    // is its haunch, under the rump, and the leg is longer.
    const held = { pitch: hips.rotation.x, roll: hips.rotation.z, y: hips.position.y, base: HIP };
    feet.forEach((f, k) => {
      const leg = hindLeg(form.feet, k === 0 ? 1 : -1, held, m.stand, m.feet[k]!);
      if (form.feet.float) {
        // Feet that hang in the air under it step where they are and do not stretch to reach.
        f.position.set(form.feet.pivot[0] * (k === 0 ? 1 : -1), form.feet.pivot[1] + m.feet[k]!.lift, form.feet.pivot[2] + m.feet[k]!.fore);
        f.rotation.x = m.feet[k]!.lift * 5 + fly * (0.25 + 0.8 * soar);
        return;
      }
      f.scale.y = leg.tall;
      f.position.set(...leg.at);
      f.rotation.x = leg.turn + fly * (0.25 + 0.8 * soar);
    });
    pen.visible = m.pen > 0.02;
    pen.scale.setScalar(Math.max(0.001, m.pen * 1.3));
    // The pad follows the arms: it is held where the hands meet, and goes up with them on a win.
    receiver.visible = m.phone > 0.02;
    receiver.scale.setScalar(Math.max(0.001, m.phone));
    padAt.visible = m.pad > 0.02;
    padAt.scale.setScalar(Math.max(0.001, m.pad));
    if (padAt.visible) {
      // Between the hands as they are this frame, and never inside the body.
      let y = 0, z = 0;
      for (const arm of arms) {
        hand.copy(handOff).applyEuler(arm.rotation).add(arm.position);
        y += hand.y / 2;
        z += hand.z / 2;
      }
      grip.position.set(0, form.gait === "waddle" ? form.arms.pivot[1] - 0.15 : y, Math.max(z, padFront) + 0.02);
    }

    // Blinks, sometimes twice.
    const b = t % 3.7;
    const lid = (x: number) => (x > 0 && x < 0.16 ? Math.abs(1 - x / 0.08) : 1);
    const open = (mood.still ? 1 : Math.min(lid(b), Math.floor(t / 3.7) % 3 === 0 ? lid(b - 0.3) : 1)) * (sleep > 0.25 ? 0 : 1);
    const looking = mood.still || work > 0.5 ? 0 : Math.sin(t * 0.55) > 0.82 ? 1 : Math.sin(t * 0.55 + 2.4) > 0.82 ? -1 : 0;
    glance += (looking * awake - glance) * ease * 0.6;
    face.set(open, happy, glance, m.say * awake);
    // Its drawn parts hear what it is doing: lain down, turned on the spot, off the floor, down to rest, speaking.
    const said = m.say * awake;
    rig.acts?.set(rig.drawn ? smooth(Math.min(1, sleep)) : 0, m.yaw + m.spin, mood.still ? 0 : Math.min(1, sleep + 0.5 * sat * awake), mood.still ? 0 : Math.max(0, m.y * 2 + Math.max(0, m.stretch) * 2 + said * 0.22) * awake, said);

    if (tail && form.tail) {
      const quick = 1 + happy * 0.8;
      const wag = mood.still ? 0 : Math.sin(t * form.tail.speed * quick) * form.tail.swing * quick * awake;
      if (form.tail.speed > 5) tail.rotation.z = wag;
      else tail.rotation.y = wag;
      // Going along, the tail streams out behind.
      tail.rotation.x = -0.5 * Math.min(1, pace * 1.6) - m.pitch * 0.8;
    }

    let hung = 0;
    if (aloft) {
      const fast = i === 3;
      // Asleep, stood at its work or sat with others, it folds its wings and comes down. A move asked for by
      // name is done on the floor, but for flying; one too young to fly comes down as soon as it is let.
      const down = move ? (asked?.fly ? 0 : 1) : flies ? Math.max(sleep, mood.busy || mood.working || mood.down || mood.gaming || mood.call !== undefined ? 1 : 0) : 1;
      landed += (down - landed) * (mood.still ? 1 : 1 - Math.exp(-dt * 2.6));
      // Hanging in one place takes quick beats. Going along, slower and deeper ones, and the big ones glide between.
      const rate = ((fast ? 15 : 10) - (fast ? 6 : 5.5) * soar) * tune.speed;
      if (!mood.still) beat += dt * rate;
      const rests = i === 4 ? soar * Math.max(0, Math.sin(t * 0.9)) ** 2 * 0.8 : 0;
      const sweep = (0.5 - 0.1 * soar) * (1 - rests);
      // The stroke down is quicker than the stroke up.
      const stroke = Math.sin(beat + 0.45 * Math.sin(beat));
      const flap = mood.still ? 0.2 : (stroke * sweep + 0.14) * fly - 0.5 * (1 - fly);
      wings.forEach((w, k) => {
        const side = k === 0 ? 1 : -1;
        // Going along, the wings lie back flat across the air, swept behind it, and beat up and down from there.
        w.rotation.set(-m.pitch * fly - 1.15 * soar, 0, side * flap);
      });
      // It climbs as it gets going and sinks a little as it slows, and each stroke down lifts it.
      const top = mood.alt ?? (move ? 0.5 : CRUISE[i]!);
      const level = top * (0.8 + 0.2 * soar * soar * (3 - 2 * soar));
      const was = height;
      height += (level - height) * (mood.still ? 1 : 1 - Math.exp(-dt * 1.2));
      if (!mood.still && dt > 0) climb += ((height - was) / dt - climb) * ease * 0.4;
      hung = mood.still ? 0 : (height + Math.sin(t * 1.3) * 0.03 + Math.sin(t * 0.55) * 0.1 * soar - (wings.length ? Math.sin(beat) * 0.035 * sweep : 0)) * fly;
    }
    // One that hangs over the floor: up where it stands, bobbing, and down on the floor to sit or sleep.
    if (tune.hover > 0) hung += mood.still ? tune.hover * h : (tune.hover * h + Math.sin(t * 1.7) * 0.018) * awake * (1 - sat) * (1 - fly);
    float.position.y = hung;

    // Hands that hang in the air come along a moment after the body, and drift a little by themselves.
    const off = lift + float.position.y;
    trail += (off - trail) * (mood.still ? 1 : 1 - Math.exp(-dt * 9));
    if (form.arms.float) arms.forEach((a, k) => (a.position.y = form.arms.pivot[1] + Math.max(-0.16, Math.min(0.16, (trail - off) / h)) + (mood.still ? 0 : Math.sin(t * 2.1 + k * 2.4) * 0.014 * awake)));
    return off;
  };

  tick(0, { busy: false, hover: false, still: true });
  last = -1;
  // The visible crown in rig coordinates. Drawn bodies get their measured top after dressing.
  const crownHeight = Math.max(...[made.body, made.head].map(geometry => {
    if (!geometry) return 0;
    if (!geometry.boundingBox) geometry.computeBoundingBox();
    return geometry.boundingBox!.max.y;
  }));
  return { group, tick, crownHeight, anchors: rig.anchors, play, playing: () => move, height: h };
}
