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
export type Limb = { pivot: V3; tip: V3; parts: Part[]; reach?: readonly [number, number]; haunch?: V3 };
/** How a species gets about: on four legs, rocking on two, in hops, or low and quick. */
export type Gait = "trot" | "waddle" | "hop" | "scurry";

export type Form = {
  parts: Part[];
  gait: Gait;
  arms: Limb;
  feet: Limb;
  /** A head that turns on its neck, for those that go on all fours: the body tips forward and the head stays up. */
  head?: { pivot: V3; parts: Part[] };
  paints: Paint[];
  /** Where the eyes sit, seen from the front. They are placed on the surface. */
  eyes: { x: number; y: number; r: number };
  /** Height of a mouth that can smile and open. Birds have a beak instead. */
  mouth?: number;
  tail?: { pivot: V3; parts: Part[]; paints: Paint[]; speed: number; swing: number };
  /** Where a wing joins the right side. A colour means the species has wings of its own; without one they are pearl. */
  wing: { at: V3; color?: string; tip?: string };
  /** Height of the neck, for those that wear a collar in the egg's accent colour. */
  neck?: number;
  /** The top of the head. */
  top: number;
};

export const PINK = "#FF8FA8";
export const CREAM = "#FFF5E4";
export const WHITE = "#FFFFFF";
