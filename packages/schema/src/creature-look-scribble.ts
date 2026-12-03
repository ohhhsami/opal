// A scribble as a shape (plan/38-figure-look.md, Scribbles): one line of a round pen that never lifts, as a child
// draws: ovals over ovals, a ball of them, a funnel, a snail, a zigzag, a wave, or a handful of straight strokes.
// The pen changes colour as it goes, each colour for a different length. No imports but the clamps.
import type { Clamper, Raw } from "./creature-look-clamp.ts";

/**
 * What the pen does. `loops`: ovals one after another across the width, each over the last. `ball`: ovals about
 * one middle, each turned from the one before: a head, a cloud, a tuft. `twister`: ovals stacked from a point
 * below to wide above: a tornado. `spiral`: out from the middle, as a snail's shell. `hatch`: straight strokes
 * back and forth down the height, as colouring in. `wave`: one line up and down across the width. `sticks`:
 * straight strokes, each by itself, along the height: a limb, rain, straw.
 */
export const SCRIBBLE_KINDS = ["loops", "ball", "twister", "spiral", "hatch", "wave", "sticks"] as const;
export type ScribbleKind = (typeof SCRIBBLE_KINDS)[number];

export const SCRIBBLE_LIMITS = { laps: 24, pens: 6, boil: 8, seed: 999 } as const;

/** What a scribble says about itself, beside what every shape may say. */
export type ScribbleSays = {
  scribble: ScribbleKind;
  /** How many ovals, or how many strokes. */
  laps: number;
  /** The colours the pen takes in turn along the line, each for a different length. None: the part's own colour. */
  pens: string[];
  /** How heavy the pen is, 1 being usual: 0.3 is a fine point, 4 a fat crayon. */
  bold: number;
  /** 0 is drawn with care, 1 with none: ovals of every size, strokes that miss. */
  wild: number;
  /** Which scribble of the many there could be. */
  seed: number;
  /** How many times it is drawn, each a little differently, shown in turn `fps` times a second: a line that is alive. */
  boil: number;
  fps: number;
  /** Each picture is the line a step further round, so ovals turn as a twister does. */
  roll?: boolean;
};

export function scribbleSays(c: Clamper, r: Raw, where: string, ink: string): ScribbleSays {
  const says: ScribbleSays = {
    scribble: c.oneOf(r.scribble, SCRIBBLE_KINDS, "loops", `${where}.scribble`),
    laps: Math.round(c.number(r.laps, 1, SCRIBBLE_LIMITS.laps, 7, `${where}.laps`)),
    pens: c.list(r.pens, SCRIBBLE_LIMITS.pens, `${where}.pens`).map((v, i) => c.colour(v, ink, `${where}.pens[${i}]`)),
    bold: c.number(r.bold, 0.2, 4, 1, `${where}.bold`),
    wild: c.number(r.wild, 0, 1, 0.5, `${where}.wild`),
    seed: Math.round(c.number(r.seed, 0, SCRIBBLE_LIMITS.seed, 0, `${where}.seed`)),
    boil: Math.round(c.number(r.boil, 1, SCRIBBLE_LIMITS.boil, 1, `${where}.boil`)),
    fps: c.number(r.fps, 0.25, 24, 6, `${where}.fps`),
  };
  if (r.roll === true) says.roll = true;
  return says;
}
