// The moves every creature has (plan/37-creatures.md), whatever it is made of. Each is a pose from moment to
// moment, written so a body without the limbs it asks for still says the same thing with what it has.
// Plain numbers, so it runs and tests without a GPU.
import type { CreatureMove } from "@egg/schema/creature";
import type { Gait, Tune } from "./form.ts";
import { chat, rest } from "./motion.ts";
import type { Arm, Motion } from "./motion.ts";

/**
 * What a body has to move with. `wings` is arms that are wings, held out and not swung. `fours` stands or runs
 * on its arms. `out` and `fore` are how far out to the side and how far forward its arms already point as they
 * are sculpted, from hanging straight down: a move says where a hand goes, so an arm already there has less far to turn.
 * `legs` is how long its legs are and `drop` how far its trunk stands off the floor on them, for one written with
 * legs long enough to matter: none for the rest, which sit as they always have.
 */
export type Has = { arms: boolean; feet: boolean; wings: boolean; fours: boolean; sits: boolean; out: number; fore: number; legs: number; drop: number };

export const hasOf = (gait: Gait, arms: boolean, feet: boolean, out = 0, fore = 0, legs = 0, drop = 0): Has => ({ arms, feet, wings: gait === "waddle", fours: gait === "trot" || gait === "amble", sits: gait === "trot", out, fore, legs, drop });

/** How far down a trunk on legs comes to sit, and how far forward its feet go so the legs keep their length. */
export function seat(has: Has): { down: number; fore: number } {
  const down = Math.max(0.085, has.drop);
  return { down, fore: Math.max(0.11, Math.sqrt(Math.max(0, has.legs ** 2 - Math.max(0, has.legs - down) ** 2))) };
}
/** How far an arm turns to point `to` from straight down, given where it points already. */
const lift = (to: number, already: number): number => Math.max(0, to - already);

/**
 * What a move asks. `pose` is held over whatever else the body is doing: all of it when `whole`, only the arms
 * and the face when not, so a wave goes on over a walk. The rest is what it asks of the creature's own life:
 * going along at `pace`, in the air, asleep, sat down.
 */
export type Asked = { pose: Motion | null; whole: boolean; pace?: number; fly?: boolean; asleep?: boolean; down?: boolean };

/** How long each lasts when it is done once, in seconds at the usual tempo. The others go on. */
export const MOVE_SECONDS: Partial<Record<CreatureMove, number>> = { jump: 1.15, wave: 2.1, cheer: 2.2 };

const TAU = Math.PI * 2;
const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const both = (a: Arm): [Arm, Arm] => [{ ...a }, { ...a }];

/** A jump: gather, leave the floor stretched out, hang, come down and sink into the landing. `u` is 0 to 1 through it. */
function jump(u: number, has: Has): Motion {
  const m = rest();
  const gather = smooth(0, 0.16, u) * (1 - smooth(0.16, 0.24, u));
  const v = (u - 0.2) / 0.5;
  const air = v > 0 && v < 1 ? Math.sin(Math.PI * v) : 0;
  const land = smooth(0.68, 0.74, u) * (1 - smooth(0.74, 1, u));
  m.y = air * 0.42;
  m.stretch = -0.13 * gather + 0.1 * Math.sin(Math.PI * Math.min(1, Math.max(0, v * 2))) * (v < 0.5 ? 1 : 0) - 0.12 * land + 0.03 * air;
  m.rise = -0.03 * gather - 0.03 * land;
  m.pitch = 0.1 * gather - 0.08 * air;
  const up = smooth(0.16, 0.3, u) * (1 - smooth(0.6, 0.78, u));
  m.arms = has.wings ? both({ swing: 0, out: lift(1.5, has.out) * up - 0.1 * gather }) : has.fours ? both({ swing: lift(1.3, has.fore) * up - 0.3 * gather, out: 0.15 * up }) : both({ swing: 0.3 * up - 0.5 * gather, out: lift(2.2, has.out) * up });
  m.feet = [0, 1].map(() => ({ fore: -0.05 * air, lift: 0.03 * air })) as Motion["feet"];
  m.glad = up;
  return m;
}

/** A wave: one hand up and going from side to side. With no arm to raise, all of it leans from side to side instead. */
function wave(t: number, has: Has): Motion {
  const m = rest();
  const swing = Math.sin(t * 9.5);
  if (has.wings) m.arms[0] = { swing: 0.1, out: lift(1.8, has.out) + swing * 0.3 };
  else if (has.fours) m.arms[0] = { swing: lift(2.4, has.fore) + swing * 0.12, out: 0.35 + swing * 0.3 };
  else m.arms[0] = { swing: 0.15, out: lift(2.45, has.out) + swing * 0.36 };
  m.arms[1] = { swing: 0, out: 0.08 };
  m.roll = -0.07 + swing * 0.015;
  m.yaw = -0.08;
  m.glad = 1;
  if (!has.arms) {
    // The whole of it is the hand.
    const rock = Math.sin(t * 6.2);
    m.roll = rock * 0.26;
    m.yaw = Math.cos(t * 6.2) * 0.1;
    m.y = Math.abs(rock) * 0.035;
    m.stretch = 0.03 * Math.abs(rock);
  }
  return m;
}

/** A cheer: both hands thrown up, bouncing on the spot. One that stands on its hands rears up; one with none spins. */
function cheer(t: number, has: Has): Motion {
  const m = rest();
  const beat = Math.abs(Math.sin(t * 5.4));
  const shake = Math.sin(t * 16) * 0.1;
  m.y = beat * 0.13;
  m.stretch = 0.07 * beat - 0.04 * (1 - beat);
  m.glad = 1;
  if (has.wings) m.arms = [{ swing: 0, out: lift(1.75, has.out) + shake * 2 }, { swing: 0, out: lift(1.75, has.out) - shake * 2 }];
  else if (has.fours) {
    m.arms = [{ swing: lift(2.5, has.fore) + shake, out: 0.4 }, { swing: lift(2.5, has.fore) - shake, out: 0.4 }];
    m.pitch = has.sits ? -0.12 : -0.42;
    m.nod = has.sits ? 0 : 0.3;
  } else m.arms = [{ swing: 0.1, out: lift(2.7, has.out) + shake * 1.6 }, { swing: 0.1, out: lift(2.7, has.out) - shake * 1.6 }];
  if (!has.arms) {
    // A turn in the air on every other bound.
    const bound = (t * 5.4) / Math.PI;
    const n = Math.floor(bound);
    m.spin = (n % 2 === 1 ? smooth(0, 1, bound - n) : 0) * TAU;
    m.y = beat * 0.2;
    m.stretch = 0.1 * beat - 0.06 * (1 - beat);
  }
  return m;
}

/** A dance: down on the beat, rocking from side to side, hands up in turn, a step to each side, and a turn every eighth bar. */
function dance(t: number, has: Has): Motion {
  const m = rest();
  const b = t * 6.6;
  const down = Math.max(0, Math.sin(b)) ** 2;
  const side = Math.sin(b / 2);
  const bar = b / (Math.PI * 4);
  const turn = Math.floor(bar) % 4 === 3 ? smooth(0, 1, bar - Math.floor(bar)) * TAU : 0;
  m.rise = -0.035 * down;
  m.stretch = -0.07 * down + 0.03;
  m.y = Math.max(0, -Math.sin(b)) * 0.05;
  m.roll = side * 0.17;
  m.yaw = Math.sin(b / 4) * 0.4;
  m.spin = turn;
  m.pitch = 0.04 * Math.sin(b);
  m.nod = 0.12 * Math.sin(b);
  const up = (k: number): number => 0.5 + 0.5 * Math.sin(b / 2 + k * Math.PI);
  const high = lift(2.2, has.out);
  if (has.wings) m.arms = [{ swing: 0, out: 0.4 + 0.9 * up(0) }, { swing: 0, out: 0.4 + 0.9 * up(1) }];
  else if (has.fours) m.arms = [{ swing: 0.25 + 1.3 * up(0) * (has.sits ? 1 : 0.5), out: 0.2 * up(0) }, { swing: 0.25 + 1.3 * up(1) * (has.sits ? 1 : 0.5), out: 0.2 * up(1) }];
  else m.arms = [{ swing: 0.3 * Math.sin(b), out: high * up(0) - 0.25 * up(1) }, { swing: -0.3 * Math.sin(b), out: high * up(1) - 0.25 * up(0) }];
  m.feet = [{ fore: 0.03 * side, lift: Math.max(0, side) ** 2 * 0.05 }, { fore: -0.03 * side, lift: Math.max(0, -side) ** 2 * 0.05 }];
  m.glad = 0.5 + 0.5 * Math.sin(b / 8) > 0.3 ? 1 : 0;
  if (!has.arms) {
    // With no hands to put up, all of it rocks further and leaves the floor on the off beat.
    m.roll = side * 0.3;
    m.y = Math.max(0, -Math.sin(b)) * 0.11;
  }
  return m;
}

/** Sat down: sunk onto the floor and leant back a little, feet out in front, looking about. */
function sit(t: number, has: Has): Motion {
  const m = rest();
  const look = Math.sin(t * 0.7);
  m.yaw = look * 0.12;
  m.nod = 0.06 * Math.sin(t * 1.1);
  if (has.sits) {
    // It sits as it stands: it settles, and its tail does the rest.
    m.stretch = -0.03;
    m.pitch = -0.04;
  } else if (has.fours) {
    m.pitch = -0.36;
    m.rise = -0.03;
    m.nod += 0.3;
    m.feet = [{ fore: 0.07, lift: 0 }, { fore: 0.07, lift: 0 }];
    m.arms = both({ swing: -0.3, out: 0 });
  } else {
    // On long legs it comes all the way down, and they go straight out in front along the floor.
    const { down, fore } = seat(has);
    m.rise = has.feet ? -down : 0;
    m.stretch = has.feet ? -0.02 : -0.1;
    m.pitch = -0.14;
    m.feet = [{ fore, lift: 0.004 }, { fore, lift: 0.004 }];
    m.arms = has.wings ? both({ swing: 0, out: 0.06 }) : both({ swing: 0.25, out: 0.22 });
  }
  return m;
}

/**
 * What a move asks at `t` seconds into it. `tune` is the creature's own way of moving: its tempo sets how fast
 * the move goes, and the rest shapes it afterwards (`styled`).
 */
export function askOf(move: CreatureMove, t: number, has: Has, reach: readonly [number, number], tune: Tune): Asked {
  const u = t * tune.speed;
  if (move === "walk") return { pose: null, whole: false, pace: 0.42 };
  if (move === "run") return { pose: null, whole: false, pace: 1 };
  if (move === "fly") return { pose: null, whole: false, fly: true, pace: 0.5 };
  if (move === "sleep") return { pose: null, whole: false, asleep: true, down: true };
  if (move === "sit") return { pose: sit(u, has), whole: true, down: true };
  if (move === "jump") return { pose: jump((u % 1.5) / MOVE_SECONDS.jump!, has), whole: true };
  if (move === "wave") return { pose: wave(u, has), whole: !has.arms };
  if (move === "cheer") return { pose: cheer(u, has), whole: true };
  if (move === "dance") return { pose: dance(u, has), whole: true };
  if (move === "talk") {
    // Its turn at a table, stood up: it talks with its hands, and its mouth goes with the words.
    const pose = chat(u, 1, reach);
    const words = Math.sin(u * 7.3) * 0.12 + Math.sin(u * 4.1) * 0.06;
    pose.say = Math.min(1, Math.abs(words) * 7) * (0.55 + 0.45 * Math.sin(u * 13));
    if (!has.arms) {
      // With no hands to talk with, all of it tips this way and that on each word and comes up off the floor a little.
      pose.roll = words * 1.2;
      pose.y = Math.abs(words) * 0.3;
      pose.stretch = Math.abs(words) * 0.3;
    }
    if (has.fours && !has.sits) {
      // Stood on its hands it cannot talk with them: one paw comes up now and then, and its head does the rest.
      const paw = Math.max(0, Math.sin(u * 1.3)) ** 3;
      pose.arms = [{ swing: lift(1.5, has.fore) * paw, out: 0.2 * paw }, { swing: 0, out: 0 }];
      pose.nod = words * 1.2;
    }
    return { pose, whole: !has.arms };
  }
  return { pose: null, whole: false };
}

/**
 * A pose in a creature's own manner: how far it leaves the floor, how much it rocks, how far its arms go, how
 * soft it is. `legs` is arms that are stood on, which keep their reach. A gesture keeps most of its shape
 * whatever the creature: a wave is still a wave. On one with no arms (`all`) the whole body is the gesture, so its
 * rocking and its leaving the floor keep their shape as an arm would.
 */
export function styled(m: Motion, tune: Tune, legs: boolean, gesture = false, all = false): Motion {
  const kept = (own: number): number => (gesture && all ? Math.min(1.15, 0.65 + 0.35 * own) : own);
  m.y *= kept(tune.bounce);
  m.stretch *= tune.squash;
  m.roll *= kept(tune.sway);
  m.yaw *= kept(tune.sway);
  const reach = gesture ? Math.min(1.15, 0.65 + 0.35 * tune.swing) : tune.swing;
  if (!legs) m.arms.forEach((a) => {
    a.swing *= reach;
    a.out *= reach;
  });
  return m;
}
