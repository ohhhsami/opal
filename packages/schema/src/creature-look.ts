// How a creature is drawn (plan/37-creatures.md, plan/38-figure-look.md). No imports.
// A look is data a hatchling writes: a style, a line, a fill, and flat parts: shapes cut from card that hang from
// the creature. `clampLook` brings anything into a look that can be drawn and never refuses.

/** Felt is the room's own material. Outline is flat colour with a coloured line round the figure. */
export const CREATURE_LOOKS = ["felt", "outline"] as const;
export type CreatureLookName = (typeof CREATURE_LOOKS)[number];

/** What a flat part, or a mark drawn on one, is cut as. */
export const FLAT_SHAPES = ["disc", "box", "ring", "arc", "star", "heart", "drop", "moon", "poly", "pixels"] as const;
export type FlatShape = (typeof FLAT_SHAPES)[number];

/** How a flat part lies: across the creature, along its side, level, or always turned to whoever looks. */
export const FLAT_FACINGS = ["front", "side", "up", "viewer"] as const;
export type FlatFacing = (typeof FLAT_FACINGS)[number];

export const LOOK_LIMITS = { flats: 12, marks: 16, path: 32, grid: 16, inks: 8, trail: 12, anchor: 16 } as const;
export const LOOK_DEFAULTS = { line: "#ff4f3a", weight: 1, shade: 0.5, thick: 0.02, ink: "#2a1b3d", card: "#ffffff" } as const;

/** What every shape may say about itself. Each shape reads only what it needs. */
export type ShapeSays = {
  /** A box's corners, 0 square to 1 fully round. */
  round?: number;
  /** How far in the inside comes, 0 to 0.95: the hole of a ring, how thin an arc is, how deep a star's notches are. */
  hole?: number;
  /** How much of a circle an arc covers, in degrees. It hangs like a smile until it is turned. */
  sweep?: number;
  /** A star's points. */
  points?: number;
  /** A shape of your own: its corners in order, each from -1 to 1 across the size. */
  path?: [number, number][];
  /** A picture in squares: one string a row, one character a square. `.` and space are empty. */
  rows?: string[];
  /** The colour of each character in `rows`. One not listed is the part's own colour. */
  inks?: Record<string, string>;
};

/** Something drawn on the face of a flat part: an eye, a mouth, a symbol. Its place is on the part, from its middle. */
export type FlatMark = ShapeSays & { shape: FlatShape; pos: [number, number]; size: [number, number]; turn: number; color: string };

/**
 * A flat part: a shape cut from card, hung on the creature. Places and sizes are in the creature's own units, as
 * its solids are: it is about one tall and stands on y = 0, x is its right, y up, z its front.
 */
export type FlatPart = ShapeSays & {
  /** The anchor it moves with: `pos` is still where it is on the creature. One the creature lacks falls back to its body. */
  at: string;
  shape: FlatShape;
  pos: [number, number, number];
  size: [number, number];
  /** Turned in its own plane, in degrees. */
  turn: number;
  facing: FlatFacing;
  /** Tipped from how it lies, in degrees: back about its own width, then round about its own height. */
  tilt: [number, number];
  color: string;
  /** Whether the figure's line runs round it. */
  line: boolean;
  /** How thick the card is. Thick enough, a picture in squares is a figure of blocks. */
  thick: number;
  marks: FlatMark[];
  /** Copies trailing off behind it, each a step further and a little smaller: a tail of squares. */
  trail?: { count: number; step: [number, number, number]; shrink: number };
  /** Turns in its own plane, in turns a second. */
  spin: number;
  /** Drifts this far each way and back, `rate` times a second. Each copy in a trail follows the one before. */
  sway: [number, number, number];
  rate: number;
};

export type CreatureLook = {
  style: CreatureLookName;
  /**
   * The line round the figure. One colour and one pen for everyone is what makes a crowd of unlike figures one
   * crowd, so leave both alone unless the figure asks for it. `weight` 1 is everyone's pen; 2 is twice as heavy.
   */
  line: { color: string; weight: number };
  /** The fill is flat. `shade` is how strong the one drawn tone on a solid's shaded side is, 0 (none) to 1. */
  fill: { shade: number };
  flats: FlatPart[];
};

type Raw = Record<string, unknown>;
const HEX = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i;

/** Clamps as they go, and say what they changed. */
function clamper(fixed: string[]) {
  const said = (where: string, what: string) => {
    if (fixed.length < 24) fixed.push(`${where}: ${what}`);
  };
  const object = (v: unknown): Raw => (v && typeof v === "object" && !Array.isArray(v) ? (v as Raw) : {});
  const number = (v: unknown, least: number, most: number, otherwise: number, where: string): number => {
    if (v === undefined) return otherwise;
    if (typeof v !== "number" || !Number.isFinite(v)) {
      said(where, `not a number, ${otherwise} used`);
      return otherwise;
    }
    if (v < least || v > most) said(where, `${v} brought to ${Math.min(most, Math.max(least, v))}`);
    return Math.min(most, Math.max(least, v));
  };
  const colour = (v: unknown, otherwise: string, where: string): string => {
    if (v === undefined) return otherwise;
    if (typeof v !== "string" || !HEX.test(v)) {
      said(where, `not a colour like #ff4f3a, ${otherwise} used`);
      return otherwise;
    }
    const h = v.toLowerCase();
    return h.length === 4 ? `#${h[1]}${h[1]}${h[2]}${h[2]}${h[3]}${h[3]}` : h;
  };
  const oneOf = <T extends string>(v: unknown, all: readonly T[], otherwise: T, where: string): T => {
    if (all.includes(v as T)) return v as T;
    if (v !== undefined) said(where, `not one of ${all.join(", ")}; ${otherwise} used`);
    return otherwise;
  };
  const list = (v: unknown, most: number, where: string): unknown[] => {
    if (v === undefined) return [];
    if (!Array.isArray(v)) {
      said(where, "not a list, left out");
      return [];
    }
    if (v.length > most) said(where, `cut to ${most}`);
    return v.slice(0, most);
  };
  /** Two or three numbers. One number alone is taken for each, so a size may be said once. */
  const numbers = <N extends 2 | 3>(v: unknown, n: N, least: number, most: number, otherwise: number, where: string) => {
    if (v !== undefined && !Array.isArray(v) && typeof v !== "number") said(where, `not ${n} numbers, ${otherwise} used`);
    return Array.from({ length: n }, (_, i) => number(Array.isArray(v) ? v[i] : typeof v === "number" ? v : undefined, least, most, otherwise, where)) as N extends 2 ? [number, number] : [number, number, number];
  };
  return { said, object, number, colour, oneOf, list, numbers };
}

type Clamper = ReturnType<typeof clamper>;

function shapeSays(c: Clamper, r: Raw, shape: FlatShape, where: string): ShapeSays {
  const says: ShapeSays = {};
  if (shape === "box") says.round = c.number(r.round, 0, 1, 0.3, `${where}.round`);
  if (shape === "ring" || shape === "arc" || shape === "star") says.hole = c.number(r.hole, 0, 0.95, shape === "arc" ? 0.7 : 0.5, `${where}.hole`);
  if (shape === "arc") says.sweep = c.number(r.sweep, 10, 360, 150, `${where}.sweep`);
  if (shape === "star") says.points = Math.round(c.number(r.points, 3, 12, 5, `${where}.points`));
  if (shape === "poly") {
    const path = c.list(r.path, LOOK_LIMITS.path, `${where}.path`).map((p, i) => c.numbers(p, 2, -1, 1, 0, `${where}.path[${i}]`));
    // Fewer than three corners is no shape: a triangle stands in.
    says.path = path.length >= 3 ? path : [[0, 1], [-1, -1], [1, -1]];
    if (path.length < 3) c.said(`${where}.path`, "needs three corners, a triangle used");
  }
  if (shape === "pixels") {
    const rows = c.list(r.rows, LOOK_LIMITS.grid, `${where}.rows`).map((row) => (typeof row === "string" ? row.slice(0, LOOK_LIMITS.grid) : ""));
    says.rows = rows.some((row) => /[^. ]/.test(row)) ? rows : ["x"];
    if (says.rows !== rows) c.said(`${where}.rows`, "no squares, one used");
    const inks: Record<string, string> = {};
    for (const [k, v] of Object.entries(c.object(r.inks)).slice(0, LOOK_LIMITS.inks)) if (k.length === 1 && k !== "." && k !== " ") inks[k] = c.colour(v, LOOK_DEFAULTS.ink, `${where}.inks.${k}`);
    says.inks = inks;
  }
  return says;
}

function mark(c: Clamper, raw: unknown, where: string): FlatMark {
  const r = c.object(raw);
  const shape = c.oneOf(r.shape, FLAT_SHAPES, "disc", `${where}.shape`);
  return {
    shape,
    pos: c.numbers(r.pos, 2, -3, 3, 0, `${where}.pos`),
    size: c.numbers(r.size, 2, 0.005, 3, 0.05, `${where}.size`),
    turn: c.number(r.turn, -360, 360, 0, `${where}.turn`),
    color: c.colour(r.color, LOOK_DEFAULTS.ink, `${where}.color`),
    ...shapeSays(c, r, shape, where),
  };
}

function flat(c: Clamper, raw: unknown, where: string, anchors: readonly string[] | undefined): FlatPart {
  const r = c.object(raw);
  const shape = c.oneOf(r.shape, FLAT_SHAPES, "disc", `${where}.shape`);
  let at = typeof r.at === "string" && /^[a-zA-Z]{1,16}$/.test(r.at) ? r.at : "body";
  if (anchors && !anchors.includes(at)) at = "body";
  if (r.at !== undefined && at !== r.at) c.said(`${where}.at`, "not an anchor, body used");
  const part: FlatPart = {
    at,
    shape,
    pos: c.numbers(r.pos, 3, -3, 3, 0, `${where}.pos`),
    size: c.numbers(r.size, 2, 0.01, 3, 0.3, `${where}.size`),
    turn: c.number(r.turn, -360, 360, 0, `${where}.turn`),
    facing: c.oneOf(r.facing, FLAT_FACINGS, "front", `${where}.facing`),
    tilt: c.numbers(r.tilt, 2, -180, 180, 0, `${where}.tilt`),
    color: c.colour(r.color, LOOK_DEFAULTS.card, `${where}.color`),
    line: r.line !== false,
    thick: c.number(r.thick, 0.004, 1, LOOK_DEFAULTS.thick, `${where}.thick`),
    marks: c.list(r.marks, LOOK_LIMITS.marks, `${where}.marks`).map((m, i) => mark(c, m, `${where}.marks[${i}]`)),
    spin: c.number(r.spin, -2, 2, 0, `${where}.spin`),
    sway: c.numbers(r.sway, 3, -1, 1, 0, `${where}.sway`),
    rate: c.number(r.rate, 0, 4, 0.5, `${where}.rate`),
    ...shapeSays(c, r, shape, where),
  };
  if (r.trail !== undefined) {
    const t = c.object(r.trail);
    const count = Math.round(c.number(t.count, 0, LOOK_LIMITS.trail, 4, `${where}.trail.count`));
    if (count > 0) part.trail = { count, step: c.numbers(t.step, 3, -1, 1, 0, `${where}.trail.step`), shrink: c.number(t.shrink, 0.5, 1.2, 0.85, `${where}.trail.shrink`) };
  }
  return part;
}

/**
 * Brings anything into a look that can be drawn, and says what it changed. Never refuses. `anchors`, when given,
 * are the only places a flat part may hang from.
 */
export function checkLook(raw: unknown, anchors?: readonly string[]): { look: CreatureLook; fixed: string[] } {
  const fixed: string[] = [];
  const c = clamper(fixed);
  const r = c.object(raw);
  const line = c.object(r.line);
  const fill = c.object(r.fill);
  const look: CreatureLook = {
    style: c.oneOf(r.style, CREATURE_LOOKS, "felt", "look.style"),
    line: { color: c.colour(line.color, LOOK_DEFAULTS.line, "look.line.color"), weight: c.number(line.weight, 0.4, 3, LOOK_DEFAULTS.weight, "look.line.weight") },
    fill: { shade: c.number(fill.shade, 0, 1, LOOK_DEFAULTS.shade, "look.fill.shade") },
    flats: c.list(r.flats, LOOK_LIMITS.flats, "look.flats").map((f, i) => flat(c, f, `look.flats[${i}]`, anchors)),
  };
  return { look, fixed };
}

/** Brings anything into a look that can be drawn. Never refuses. */
export function clampLook(raw: unknown, anchors?: readonly string[]): CreatureLook {
  return checkLook(raw, anchors).look;
}
