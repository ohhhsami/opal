import type { Paint, Part, V3 } from "./sdf.ts";

/**
 * One species, sculpted about one unit tall, standing on y = 0 and facing +z.
 * The body is one melted solid. Its limbs, a tail that wags and the eyes are separate so they can move.
 */
/**
 * A pair of limbs that move on their own, sculpted on the right (+x) and mirrored. `pivot` is the shoulder or
 * hip, `tip` the paw. `reach` is how an arm is held up to write: forward and outward, in radians.
 * `haunch` is where on the trunk a hind leg hangs from once it is up on all fours.
 */
export type Limb = { pivot: V3; tip: V3; parts: Part[]; reach?: readonly [number, number]; haunch?: V3; /** Hangs in the air beside the body and follows it. */ float?: boolean };
/**
 * How a species gets about: sat like a puppy and on four legs at a run (`trot`), stood on four (`amble`), walking
 * on two with its arms swinging (`stride`), rocking on two (`waddle`), in hops, low and quick (`scurry`), or
 * taking no steps at all (`glide`).
 */
export type Gait = "trot" | "waddle" | "hop" | "scurry" | "amble" | "stride" | "glide";

/**
 * How one creature moves where another would not, each 1 when left alone: its tempo, how far it leaves the
 * floor, how much it rocks, how far its arms go, how soft it is. `lean` is how it holds itself, forward in
 * radians, and `hover` how high it hangs over the floor when it stands.
 */
export type Tune = { speed: number; bounce: number; sway: number; swing: number; squash: number; lean: number; hover: number };
export const PLAIN: Tune = { speed: 1, bounce: 1, sway: 1, swing: 1, squash: 1, lean: 0, hover: 0 };

/** The box a piece is sculpted in: its least corner and its most. */
export type Box = readonly [V3, V3];

/**
 * Everything below `top` is what a creature written as a document can add. A species written in code leaves
 * it out and is built and moves as it always has. A limb with no parts is a limb the body does not have.
 */
export type Form = {
  parts: Part[];
  gait: Gait;
  arms: Limb;
  feet: Limb;
  /** A head that turns on its neck, for those that go on all fours: the body tips forward and the head stays up. */
  head?: { pivot: V3; parts: Part[] };
  paints: Paint[];
  /** Where the eyes sit, seen from the front. They are placed on the surface. `x` 0 is one eye; `none` is no eyes. */
  eyes: { x: number; y: number; r: number; none?: boolean };
  /** Height of a mouth that can smile and open. Birds have a beak instead. */
  mouth?: number;
  tail?: { pivot: V3; parts: Part[]; paints: Paint[]; speed: number; swing: number };
  /** Where a wing joins the right side. A colour means the species has wings of its own; without one they are pearl. `none` flies without. */
  wing: { at: V3; color?: string; tip?: string; none?: boolean; /** 1 when left out: the usual wing. */ size?: number };
  /** Height of the neck, for those that wear a collar in the egg's accent colour. */
  neck?: number;
  /** The top of the head. */
  top: number;
  tune?: Tune;
  /** How tall it stands at stages 1 to 4. */
  sizes?: readonly [number, number, number, number];
  /** Where each piece is sculpted, when it does not fit the usual boxes. */
  boxes?: { body: Box; head?: Box; tail?: Box; arm?: Box; foot?: Box };
};

export const PINK = "#FF8FA8";
export const CREAM = "#FFF5E4";
export const WHITE = "#FFFFFF";
