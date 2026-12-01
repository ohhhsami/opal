// What the Monsters have in common: the newborn's body, the kinds of limb, and how a line picks a form for a stage.
import { PINK } from "../form.ts";
import type { Box, Form, Limb } from "../form.ts";
import { ball, limb, pair, paintPair, part } from "../sdf.ts";
import type { Paint, Part, V3 } from "../sdf.ts";
import type { Monster, MonsterInfo } from "./types.ts";

/** The box a body is sculpted in when a form says nothing, for a form that only needs more room for its tail. */
export const BODY: Box = [[-0.62, -0.06, -0.72], [0.62, 1.44, 0.58]];

/** The white of an eye: an oval on the face a little larger than the eye itself, which then reads as its pupil. */
const WHITE_OF_EYE = "#FFFFFF";
function eyeWhites(eyes: Form["eyes"]): Paint {
  const [wide, high] = [eyes.r * 1.5, eyes.r * 1.82];
  // Only on the front of it: the same oval through the back of its head would paint that too.
  return paintPair((x, y, z) => Math.max((Math.hypot((x - eyes.x - eyes.r * 0.1) / wide, (y - eyes.y - eyes.r * 0.12) / high) - 1) * wide, 0.06 - z), WHITE_OF_EYE, 0.006);
}

/** A line: a newborn, a middle one and a grown one, which is crowned at stage 4. Every form is given the whites of its eyes. */
export function line(info: MonsterInfo, baby: () => Form, middle: () => Form, grown: (crowned: boolean) => Form): Monster {
  const seen = (f: Form): Form => (f.eyes.none ? f : { ...f, paints: [...f.paints, eyeWhites(f.eyes)] });
  return { info, form: (stage) => seen(stage <= 1 ? baby() : stage === 2 ? middle() : grown(stage >= 4)) };
}

/** A blush on each cheek. */
export const cheeks = (x: number, y: number, z: number, r = 0.055, color = PINK): Paint => paintPair(ball([x, y, z], r), color, 0.03);
/** A round mark seen from the front or the back, wherever the surface is at that depth. */
export const spot = (x: number, y: number, z: number, r: number): ReturnType<typeof ball> => ball([x, y, z], [r, r, 0.12]);

/** A newborn: one dumpling with no line between head and body, eyes low and wide, stubs for limbs. */
export function dumpling(coat: string, foot = coat): { parts: Part[]; arms: Limb; feet: Limb; eyes: Form["eyes"]; mouth: number; wing: Form["wing"]; cheek: Paint } {
  return {
    parts: [part(ball([0, 0.2, 0], [0.22, 0.2, 0.2]), coat), part(ball([0, 0.45, 0.02], [0.31, 0.275, 0.28]), coat, 0.14)],
    arms: { pivot: [0.2, 0.27, 0.11], tip: [0.14, 0.2, 0.23], reach: [1.1, 1.2], parts: [part(limb([0.2, 0.27, 0.11], [0.145, 0.21, 0.21], 0.05, 0.04), coat)] },
    feet: stubFeet(0.12, foot),
    eyes: { x: 0.135, y: 0.47, r: 0.05 },
    mouth: 0.375,
    wing: { at: [0.2, 0.33, -0.12] },
    cheek: cheeks(0.225, 0.4, 0.2, 0.05),
  };
}

/** Flat little feet on the shortest of ankles, for one that keeps low. */
export const stubFeet = (x: number, color: string, y = 0.1): Limb => ({
  pivot: [x, y, 0.05],
  tip: [x, 0.03, 0.21],
  parts: [part(limb([x, y + 0.03, 0.04], [x, 0.045, 0.08], 0.045, 0.04), color), part(ball([x, 0.034, 0.125], [0.072, 0.036, 0.095]), color, 0.03)],
});

/** A hopper's feet: a haunch and a long sole. */
export const longFeet = (x: number, coat: string, sole: string): Limb => ({
  pivot: [x, 0.15, 0],
  tip: [x - 0.01, 0.045, 0.26],
  parts: [part(ball([x, 0.12, 0.02], [0.08, 0.1, 0.1]), coat), part(ball([x - 0.01, 0.045, 0.13], [0.085, 0.05, 0.155]), sole, 0.04)],
});

/** A short leg and a flat webbed foot. */
export const webFeet = (x: number, color: string, wide = 0.085): Limb => ({
  pivot: [x, 0.13, 0.03],
  tip: [x, 0.024, 0.22],
  parts: [part(limb([x, 0.15, 0.03], [x, 0.035, 0.06], 0.028, 0.026), color), part(ball([x, 0.024, 0.105], [wide, 0.029, 0.118]), color, 0.012)],
});

/** Short arms folded in front, for one that scurries or hops. `at` is the shoulder. */
export const shortArms = (at: V3, coat: string, hand = coat): Limb => {
  const tip: V3 = [at[0] - 0.105, at[1] - 0.07, at[2] + 0.115];
  return {
    pivot: at,
    tip,
    reach: [1.1, 1.2],
    parts: [part(limb([at[0] - 0.01, at[1], at[2] + 0.01], [tip[0] + 0.015, tip[1] + 0.01, tip[2] - 0.02], 0.052, 0.036), coat), part(ball(tip, [0.042, 0.03, 0.034], [0.3, 0, 0.35]), hand, 0.014)],
  };
};

/** A flipper or a mitt held down at the side, for one that waddles. `at` is the shoulder; it hangs `long` below. */
export const sideArms = (at: V3, color: string, long = 0.19, wide = 0.11, thick = 0.05): Limb => ({
  pivot: at,
  tip: [at[0] + long * 0.6, at[1] - long * 1.65, at[2]],
  reach: [0.4, 1.55],
  parts: [part(ball([at[0] + long * 0.29, at[1] - long * 0.8, at[2]], [thick, long, wide], [0, 0, 0.38]), color, 0.025)],
});

/** One that sits like a puppy and goes on all fours: front legs straight down, hind feet out to the sides. */
export const sitting = (coat: string, paw: string, leg = coat): Pick<Form, "gait" | "arms" | "feet"> & { body: Part[] } => ({
  body: [part(ball([0, 0.27, -0.02], [0.235, 0.27, 0.225]), coat)],
  gait: "trot",
  arms: {
    pivot: [0.11, 0.31, 0.14],
    tip: [0.11, 0.04, 0.25],
    reach: [1.75, 0.95],
    parts: [part(limb([0.11, 0.3, 0.17], [0.11, 0.07, 0.2], 0.075, 0.068), leg), part(ball([0.11, 0.04, 0.235], [0.075, 0.045, 0.09]), paw, 0.03)],
  },
  feet: {
    pivot: [0.2, 0.17, 0],
    haunch: [0.17, 0.06, -0.1],
    tip: [0.235, 0.048, 0.2],
    parts: [part(ball([0.19, 0.14, 0.01], [0.085, 0.12, 0.12]), coat), part(ball([0.235, 0.048, 0.09], [0.08, 0.052, 0.135]), leg, 0.04)],
  },
});

/**
 * The legs of one that stands on four: a straight leg under each corner of its trunk. `x` is how far apart they
 * are, `high` where they join it, `fore` and `hind` how far forward and back, `thick` the leg.
 */
export const fourLegs = (leg: string, paw: string, x = 0.16, high = 0.3, fore = 0.2, hind = -0.24, thick = 0.066): Pick<Form, "gait" | "arms" | "feet"> => {
  const one = (z: number): Limb => ({
    pivot: [x, high, z],
    tip: [x, 0.02, z + 0.02],
    reach: [1.3, 0.6],
    parts: [part(limb([x, high, z], [x, 0.065, z], thick, thick * 0.86), leg), part(ball([x, 0.038, z + 0.02], [thick, 0.038, thick * 1.45]), paw, 0.02)],
  });
  return { gait: "amble", arms: one(fore), feet: one(hind) };
};

/** Arms that hang at the sides of one that walks upright, and swing as it goes. `at` is the shoulder. */
export const hangingArms = (at: V3, coat: string, hand = coat, long = 0.22): Limb => {
  const tip: V3 = [at[0] + long * 0.4, at[1] - long, at[2] + long * 0.2];
  return { pivot: at, tip, reach: [1.5, 0.85], parts: [part(limb([at[0] - 0.01, at[1], at[2]], [tip[0] - 0.012, tip[1] + 0.03, tip[2] - 0.01], 0.06, 0.05), coat), part(ball(tip, [0.055, 0.05, 0.055]), hand, 0.03)] };
};

/** The feet of one that walks upright: a short leg and a round shoe of a foot. */
export const walkingFeet = (x: number, coat: string, sole: string): Limb => ({
  pivot: [x, 0.16, 0],
  tip: [x, 0.04, 0.2],
  parts: [part(limb([x, 0.19, 0], [x, 0.07, 0.02], 0.075, 0.065), coat), part(ball([x, 0.045, 0.085], [0.08, 0.048, 0.125]), sole, 0.03)],
});

/** A soft muzzle with a nose on it, for a face that has one. `z` is the front of the head there. */
export const muzzle = (y: number, z: number, color: string, nose: string, k = 1): Part[] => [
  pair(ball([0.046 * k, y, z], [0.062 * k, 0.046 * k, 0.05 * k]), color, 0.03),
  part(ball([0, y + 0.028 * k, z + 0.037 * k], [0.024 * k, 0.017 * k, 0.016 * k]), nose, 0.005),
];

/** The box for a body that has grown tall. */
export const TALL: Box = [[-0.62, -0.06, -0.72], [0.62, 1.72, 0.58]];
/** The box for the head of one whose nose goes out a long way in front. */
export const NOSED: Box = [[-0.62, 0.05, -0.72], [0.62, 1.44, 0.78]];

/** A limb the body does not have. */
export const none = (at: V3): Limb => ({ pivot: at, tip: at, parts: [] });
