// Hair (plan/38-figure-look.md): locks that grow from a head and are simulated, so they swing as the figure moves,
// trail behind it as it walks and fall back into their style. Written as data a hatchling writes. No imports but
// the clamps.
import type { Clamper } from "./creature-look-clamp.ts";

export const HAIR_LIMITS = { sets: 4, locks: 32, colours: 6 } as const;

/**
 * A head of hair, or one part of one: a fringe, a tail, a row of spikes. Places and sizes in the creature's units.
 * The locks grow from a row of roots round a ball (the scalp), and never go inside it.
 */
export type Hair = {
  /** The anchor it moves with, usually `head`. `pos` is still where it is on the creature. */
  at: string;
  /** The middle of the scalp. */
  pos: [number, number, number];
  /** How large the scalp is: the roots sit on it and the hair is kept off it. */
  r: number;
  /** How many locks. */
  count: number;
  /** Which way the middle of the row of roots faces, in degrees: 0 the back, 90 its right, 180 the face. */
  turn: number;
  /** How far round the head the row of roots goes, in degrees: 360 all the way round, 90 a fringe or a tail. */
  cover: number;
  /** How high on the scalp the roots are, in degrees above its middle: 0 round the middle, 70 near the crown. */
  rise: number;
  /** How long each lock is. Long hair is longer than the figure is tall. */
  length: number;
  /** How thick a lock is at its root. */
  width: number;
  /** 0: as thick at the tip as at the root. 1: to a point. */
  taper: number;
  /** Each lock takes the next. */
  colours: string[];
  /** 0: falls from the head. 1: stands straight out, as spikes or a cloud of curls. */
  lift: number;
  /** 0: straight. 1: in waves. */
  curl: number;
  /** 0: loose, swings and trails. 1: holds its style and only quivers. */
  stiff: number;
  line: boolean;
};

export function hair(c: Clamper, raw: unknown, where: string, anchors: readonly string[] | undefined, ink: string): Hair {
  const r = c.object(raw);
  let at = typeof r.at === "string" && /^[a-zA-Z]{1,16}$/.test(r.at) ? r.at : "head";
  if (anchors && !anchors.includes(at)) at = "head";
  if (r.at !== undefined && at !== r.at) c.said(`${where}.at`, "not an anchor, head used");
  const colours = c.list(r.colours, HAIR_LIMITS.colours, `${where}.colours`).map((v, i) => c.colour(v, ink, `${where}.colours[${i}]`));
  return {
    at,
    pos: c.numbers(r.pos, 3, -3, 3, 0, `${where}.pos`),
    r: c.number(r.r, 0.02, 1, 0.25, `${where}.r`),
    count: Math.round(c.number(r.count, 1, HAIR_LIMITS.locks, 12, `${where}.count`)),
    turn: c.number(r.turn, -360, 360, 0, `${where}.turn`),
    cover: c.number(r.cover, 0, 360, 220, `${where}.cover`),
    rise: c.number(r.rise, -60, 90, 20, `${where}.rise`),
    length: c.number(r.length, 0.02, 3, 0.6, `${where}.length`),
    width: c.number(r.width, 0.008, 0.3, 0.04, `${where}.width`),
    taper: c.number(r.taper, 0, 1, 0.6, `${where}.taper`),
    colours: colours.length ? colours : [ink],
    lift: c.number(r.lift, 0, 1, 0, `${where}.lift`),
    curl: c.number(r.curl, 0, 1, 0, `${where}.curl`),
    stiff: c.number(r.stiff, 0, 1, 0.2, `${where}.stiff`),
    line: r.line !== false,
  };
}
