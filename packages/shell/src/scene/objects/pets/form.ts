import type { Paint, Part, V3 } from "./sdf.ts";

/**
 * One species, sculpted about one unit tall, standing on y = 0 and facing +z.
 * The body is one melted solid. A tail that wags and the eyes are separate so they can move.
 */
export type Form = {
  parts: Part[];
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
  /** The top of the head, and whether a piece of shell can rest there on a newly hatched one. */
  top: number;
  cap: boolean;
};

export const PINK = "#FF8FA8";
export const CREAM = "#FFF5E4";
export const WHITE = "#FFFFFF";
