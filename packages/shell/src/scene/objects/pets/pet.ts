import { CapsuleGeometry, Group, Mesh, Vector3 } from "three/webgpu";
import type { Species } from "../../../types.ts";
import { GEO } from "../geometry.ts";
import type { Materials } from "../materials.ts";
import { makeFace } from "./face.ts";
import { hindLeg } from "./legs.ts";
import { meet } from "./mesher.ts";
import { chat, CYCLE, desk, fidget, mix, pad, phone, rest, stride } from "./motion.ts";
import { sculpt, wing } from "./sculpt.ts";

/** How tall a hatchling stands at each stage. A newly hatched one is small, and stands on its own. */
const HEIGHT = [0, 0.52, 0.68, 0.74, 0.8];
const WINGSPAN = [0, 0, 0, 0.8, 1.1];
/** How high it flies when nobody says: over everyone's heads. The room's life gives each flight a height of its own. */
const CRUISE = [0, 0, 0, 0.95, 1.15];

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

const PEN = new CapsuleGeometry(0.024, 0.15, 6, 12).translate(0, 0.07, 0);
/** A game pad: a short wide grip, lying across both hands, with two buttons on top. */
const PAD = new CapsuleGeometry(0.038, 0.13, 6, 12).rotateZ(Math.PI / 2);
const KNOB = new CapsuleGeometry(0.017, 0.004, 4, 8);
/** A receiver: an upright grip with a round cup at each end, one at the ear and one by the mouth. */
const GRIP = new CapsuleGeometry(0.034, 0.24, 6, 12);
const CUP = new CapsuleGeometry(0.052, 0.02, 6, 14).rotateZ(Math.PI / 2);
const UP = new Vector3(0, 1, 0);
/** The height of the hips: the trunk leans and rocks about here, and the feet stay on the floor. */
const HIP = 0.12;

const shadowed = (m: Mesh): Mesh => {
  m.castShadow = true;
  return m;
};

/**
 * One hatchling, alive: it breathes, blinks, glances about, fidgets, wags, walks on its own legs in its own
 * gait, writes at the board with a pen, curls up to sleep, and smiles when you point at it. `i` is its stage, 1 (newly hatched) to 4 (soaring).
 * `phase` keeps a room of them out of step.
 */
export function makePet(species: Species, i: number, mats: Materials, phase = 0): Pet {
  const made = sculpt(species);
  const form = made.form;
  const h = HEIGHT[i]!;
  const group = new Group();
  const float = new Group();
  const body = new Group();
  body.scale.setScalar(h);
  float.add(body);
  group.add(float);

  const hips = new Group();
  const trunk = new Group();
  hips.position.y = HIP;
  trunk.position.y = -HIP;
  hips.add(trunk);
  body.add(hips);
  trunk.add(shadowed(new Mesh(made.body, mats.clay)));
  // One that goes on all fours has a head that turns on its neck. The face and the collar go with the head.
  const neckAt = form.head?.pivot;
  const head = new Group();
  const skull = new Group();
  if (neckAt && made.head) {
    head.position.set(...neckAt);
    skull.position.set(-neckAt[0], -neckAt[1], -neckAt[2]);
    skull.add(shadowed(new Mesh(made.head, mats.clay)));
  }
  head.add(skull);
  trunk.add(head);
  const face = makeFace(made, mats);
  skull.add(...face.nodes);

  let tail: Group | null = null;
  if (made.tail && form.tail) {
    tail = new Group();
    tail.position.set(...form.tail.pivot);
    tail.add(shadowed(new Mesh(made.tail, mats.clay)));
    trunk.add(tail);
  }

  // A collar in the egg's colour, fitted to the neck, with a pearl tag.
  const neck = form.neck;
  const side = neck === undefined ? null : meet(made.dist, [1, neck, -0.02], [-1, 0, 0]);
  const front = neck === undefined ? null : meet(made.dist, [0, neck, 1], [0, 0, -1]);
  const back = neck === undefined ? null : meet(made.dist, [0, neck, -1], [0, 0, 1]);
  if (neck !== undefined && side && front && back) {
    const collar = shadowed(new Mesh(GEO.band, mats.tint));
    collar.rotation.x = Math.PI / 2;
    collar.position.set(0, neck, (front[2] + back[2]) / 2);
    collar.scale.set(side[0] - 0.005, (front[2] - back[2]) / 2 - 0.005, 0.3);
    const tag = new Mesh(GEO.sphere, mats.shell);
    tag.position.set(0, neck - 0.035, front[2] + 0.03);
    tag.scale.setScalar(0.036);
    skull.add(collar, tag);
  }

  // Arms and feet turn about their own shoulders and hips. The left of each pair is the right, mirrored.
  const pair = (at: readonly [number, number, number], geometry: typeof made.arm, into: Group) => [1, -1].map((s) => {
    const pivot = new Group();
    pivot.position.set(at[0] * s, at[1], at[2]);
    const m = shadowed(new Mesh(geometry, mats.clay));
    m.scale.x = s;
    pivot.add(m);
    into.add(pivot);
    return pivot;
  });
  const arms = pair(form.arms.pivot, made.arm, trunk);
  const feet = pair(form.feet.pivot, made.foot, body);
  // A pen for the board, held in the left hand and pointing the way the arm does.
  const pen = new Group();
  const hold = new Vector3(-(form.arms.tip[0] - form.arms.pivot[0]), form.arms.tip[1] - form.arms.pivot[1], form.arms.tip[2] - form.arms.pivot[2]);
  pen.position.copy(hold);
  pen.quaternion.setFromUnitVectors(UP, hold.clone().normalize());
  const nib = new Mesh(GEO.sphere, mats.eye);
  nib.position.y = 0.17;
  nib.scale.setScalar(0.02);
  pen.add(shadowed(new Mesh(PEN, mats.tile("#f2489b"))), nib);
  pen.visible = false;
  arms[1]!.add(pen);

  // A game pad for the TV, held where the two hands are, a little in front of the body and turned up to the face.
  const padAt = new Group();
  const grip = new Group();
  grip.rotation.x = -0.55;
  grip.add(shadowed(new Mesh(PAD, mats.tile("#3d6bff"))));
  for (const [x, c] of [[-0.05, "#f2489b"], [0.05, "#14b8b0"]] as const) {
    const knob = new Mesh(KNOB, mats.tile(c));
    knob.position.set(x, 0.03, 0.012);
    grip.add(knob);
  }
  padAt.add(grip);
  padAt.visible = false;
  trunk.add(padAt);
  const handOff = new Vector3(0, form.arms.tip[1] - form.arms.pivot[1], form.arms.tip[2] - form.arms.pivot[2]);
  const hand = new Vector3();
  // A bird's wings sit far back on a round body: it holds the pad out in front of its chest.
  const padFront = form.gait === "waddle" ? 0.42 : form.arms.pivot[2] + 0.14;

  // A receiver for the phone booth, held to the right side of the head, its top cup at the ear and its foot
  // toward the mouth. It goes with the head; the right paw comes up to it.
  const receiver = new Group();
  receiver.position.set(form.eyes.x + form.eyes.r + 0.13, form.eyes.y - 0.04, 0.06);
  receiver.rotation.set(0.25, 0, 0.3);
  for (const [y, geo] of [[0, GRIP], [0.15, CUP], [-0.15, CUP]] as const) {
    const part = shadowed(new Mesh(geo, mats.tile("#3d6bff")));
    part.position.set(y ? -0.02 : 0, y, y < 0 ? 0.03 : 0);
    receiver.add(part);
  }
  receiver.visible = false;
  skull.add(receiver);

  const wings: Group[] = [];
  const span = WINGSPAN[i]!;
  if (span > 0) {
    const own = form.wing.color;
    const geometry = wing(own, form.wing.tip);
    for (const s of [1, -1]) {
      const pivot = new Group();
      pivot.position.set(form.wing.at[0] * s, form.wing.at[1], form.wing.at[2]);
      const w = shadowed(new Mesh(geometry, own ? mats.clay : mats.shell));
      w.scale.set(span * s, span, span);
      pivot.add(w);
      trunk.add(pivot);
      wings.push(pivot);
    }
  }

  const gait = form.gait;
  const reach = form.arms.reach ?? [1.5, 0.8];
  let happy = 0;
  let landed = wings.length ? 0 : 1;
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

  const tick = (time: number, mood: Mood) => {
    const t = mood.still ? 0 : time + phase;
    const dt = last < 0 || mood.still ? 1 : Math.min(0.1, Math.max(0, time - last));
    last = time;
    const ease = mood.still ? 1 : 1 - Math.exp(-dt * 12);

    const pace = mood.still ? 0 : (mood.pace ?? 0);
    const sleep = mood.asleep ?? 0;
    const awake = 1 - sleep;
    const working = !!mood.working && !mood.still;

    // Its legs go as far as it has gone: a cycle of its gait for each stretch of floor, longer at a run.
    const walked = mood.walked ?? 0;
    const length = (CYCLE[gait][0] + (CYCLE[gait][1] - CYCLE[gait][0]) * pace) * (h / 0.6);
    if (walked > gone) phase0 += ((walked - gone) / length) * Math.PI * 2;
    gone = walked;

    // On the wing it lies forward into the air, more the faster it goes, and its feet trail behind.
    const fly = wings.length && !mood.still ? 1 - landed * landed * (3 - 2 * landed) : 0;
    const glide = fly * Math.min(1, pace * 1.25);
    soar += (glide - soar) * ease * 0.3;
    bank += (Math.max(-0.55, Math.min(0.55, -(mood.turn ?? 0) * 0.2)) * fly - bank) * ease * 0.3;
    let m = mix(rest(), stride(gait, phase0, pace), 1 - fly);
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
    if (!mood.still && u < 1 && pace < 0.05 && sleep < 0.1 && !mood.busy && work < 0.01 && chatting < 0.01 && gaming < 0.01 && calling < 0.01 && landed > 0.9) m = mix(m, fidget(gait, u, t), 1);
    const bounce = mood.busy && !mood.still ? Math.abs(Math.sin(t * 5.2)) : 0;
    // Thrown up by a jump or the pad, its arms fly up and its feet hang.
    const up = mood.still ? 0 : Math.min(1, (mood.air ?? 0) * 5) * awake;
    m.arms.forEach((a, k) => {
      if (gait === "waddle") a.out += up * 1.1;
      else a.swing += up * 1.2 + (k === 0 ? bounce : 1 - bounce) * (mood.busy ? 0.5 : 0);
    });
    m.feet.forEach((f) => (f.fore -= up * 0.04));

    // Running flat out it grins, and keeps grinning until it has slowed right down, so the grin never flickers.
    grin = fly < 0.5 && pace > (grin ? 0.45 : 0.8);
    const pleased = sleep < 0.3 && (mood.hover || bounce > 0.75 || m.glad > 0.5 || grin);
    happy += ((pleased ? 1 : 0) - happy) * ease;

    // Asleep it breathes slow and deep, sunk into itself.
    const breath = mood.still ? 0 : Math.sin(t * (2.3 - 1.3 * sleep)) * (1 + 1.6 * sleep);
    const stretch = (1 + breath * 0.02 + m.stretch + (bounce - 0.5) * 0.05 * (mood.busy ? 1 : 0)) * (1 - 0.2 * sleep);
    const wide = (2 - stretch) ** 0.5;
    body.scale.set(h * wide, h * stretch, h * wide);
    // Head tilting from side to side, a wiggle when you point at it, a lean into a run, a slump in sleep.
    const idle = awake * (1 - Math.min(1, pace * 3)) * (1 - work) * (1 - gaming) * (1 - calling);
    hips.rotation.z = mood.still ? 0.1 * sleep : (Math.sin(t * 0.65) * 0.05 * idle + (mood.hover ? Math.sin(t * 13) * 0.05 : 0)) * awake + 0.1 * sleep + m.roll;
    hips.rotation.x = m.pitch + sleep * 0.1;
    hips.position.y = HIP + m.rise;
    body.rotation.y = mood.still ? 0 : Math.sin(t * 0.4) * 0.14 * idle + m.yaw;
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
    face.set(open, happy, glance);

    if (tail && form.tail) {
      const quick = 1 + happy * 0.8;
      const wag = mood.still ? 0 : Math.sin(t * form.tail.speed * quick) * form.tail.swing * quick * awake;
      if (form.tail.speed > 5) tail.rotation.z = wag;
      else tail.rotation.y = wag;
      // Going along, the tail streams out behind.
      tail.rotation.x = -0.5 * Math.min(1, pace * 1.6) - m.pitch * 0.8;
    }

    if (wings.length) {
      const fast = i === 3;
      // Asleep, stood at its work or sat with others, it folds its wings and comes down.
      const down = Math.max(sleep, mood.busy || mood.working || mood.down || mood.gaming || mood.call !== undefined ? 1 : 0);
      landed += (down - landed) * (mood.still ? 1 : 1 - Math.exp(-dt * 2.6));
      // Hanging in one place takes quick beats. Going along, slower and deeper ones, and the big ones glide between.
      const rate = (fast ? 15 : 10) - (fast ? 6 : 5.5) * soar;
      if (!mood.still) beat += dt * rate;
      const rests = i === 4 ? soar * Math.max(0, Math.sin(t * 0.9)) ** 2 * 0.8 : 0;
      const reach = (0.5 - 0.1 * soar) * (1 - rests);
      // The stroke down is quicker than the stroke up.
      const stroke = Math.sin(beat + 0.45 * Math.sin(beat));
      const flap = mood.still ? 0.2 : (stroke * reach + 0.14) * fly - 0.5 * (1 - fly);
      wings.forEach((w, k) => {
        const side = k === 0 ? 1 : -1;
        // Going along, the wings lie back flat across the air, swept behind it, and beat up and down from there.
        w.rotation.set(-m.pitch * fly - 1.15 * soar, 0, side * flap);
      });
      // It climbs as it gets going and sinks a little as it slows, and each stroke down lifts it.
      const top = mood.alt ?? CRUISE[i]!;
      const level = top * (0.8 + 0.2 * soar * soar * (3 - 2 * soar));
      const was = height;
      height += (level - height) * (mood.still ? 1 : 1 - Math.exp(-dt * 1.2));
      if (!mood.still && dt > 0) climb += ((height - was) / dt - climb) * ease * 0.4;
      float.position.y = mood.still ? 0 : (height + Math.sin(t * 1.3) * 0.03 + Math.sin(t * 0.55) * 0.1 * soar - Math.sin(beat) * 0.035 * reach) * fly;
    }
    return lift + float.position.y;
  };

  tick(0, { busy: false, hover: false, still: true });
  last = -1;
  return { group, tick };
}
