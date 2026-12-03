// Text as a shape (plan/38-figure-look.md, Letters): rows of characters drawn in Egg's own stroke typeface, so a
// figure can be ASCII art: a face written `^-^`, a person made of letters, a prompt that blinks. No imports but the clamps.
import type { Clamper, Raw } from "./creature-look-clamp.ts";

export const TEXT_LIMITS = { chars: 24, lines: 24, frames: 8, inks: 8 } as const;

/** What a text part says about itself, beside what every shape may say. */
export type TextSays = {
  /** One string a line, one character a cell. A space is empty. Every character is a printable ASCII one. */
  rows: string[];
  /** The colour of a character, by the character itself or by its letter in `tints`. One not listed is the part's own colour. */
  inks: Record<string, string>;
  /** Colour by place: rows as `rows` are, each character naming an ink. A space leaves the character to its own ink. */
  tints?: string[];
  /** More pictures after `rows`, shown one after another `fps` times a second: a blink, a walk, a cursor. */
  frames?: string[][];
  fps?: number;
  /** How heavy the pen is, 1 being usual: 0.5 is fine, 2 is very bold. */
  bold: number;
};

const PRINTABLE = /^[\x20-\x7e]*$/;

/** One line, cut to length, with whatever is not printable ASCII written as `?`. */
function line(c: Clamper, row: unknown, where: string): string {
  if (typeof row !== "string") return "";
  const cut = row.slice(0, TEXT_LIMITS.chars);
  if (PRINTABLE.test(cut)) return cut;
  c.said(where, "only the characters on a keyboard, ? used");
  return cut.replace(/[^\x20-\x7e]/g, "?");
}

const lines = (c: Clamper, v: unknown, where: string): string[] => c.list(v, TEXT_LIMITS.lines, where).map((row) => line(c, row, where));

export function textSays(c: Clamper, r: Raw, where: string, ink: string): TextSays {
  const rows = lines(c, r.rows, `${where}.rows`);
  const says: TextSays = { rows: rows.some((row) => row.trim() !== "") ? rows : ["?"], inks: {}, bold: c.number(r.bold, 0.5, 2, 1, `${where}.bold`) };
  if (says.rows !== rows) c.said(`${where}.rows`, "no characters, one used");
  for (const [k, v] of Object.entries(c.object(r.inks)).slice(0, TEXT_LIMITS.inks)) if (k.length === 1 && k !== " ") says.inks[k] = c.colour(v, ink, `${where}.inks.${k}`);
  const tints = lines(c, r.tints, `${where}.tints`);
  if (tints.length) says.tints = tints;
  const frames = c.list(r.frames, TEXT_LIMITS.frames - 1, `${where}.frames`).map((f) => lines(c, f, `${where}.frames`));
  if (frames.length) {
    says.frames = frames;
    says.fps = c.number(r.fps, 0.25, 24, 4, `${where}.fps`);
  }
  return says;
}
