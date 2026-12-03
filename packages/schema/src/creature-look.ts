// How a creature is drawn (plan/37-creatures.md, plan/38-figure-look.md). No imports but its clamps, its hair, its blobs, its text and its scribbles.
// A look is data a hatchling writes: a style, a line, a fill, and flat parts: shapes cut from card that hang from
// the creature, swarms of small ones that move by themselves, hair, and blobs. `clampLook` brings anything into a look that can
// be drawn and never refuses.
import { clamper } from "./creature-look-clamp.ts";
import type { Clamper, Raw } from "./creature-look-clamp.ts";
import { HAIR_LIMITS, hair } from "./creature-look-hair.ts";
import type { Hair } from "./creature-look-hair.ts";
import { BLOB_KINDS, BLOB_LIMITS, blob } from "./creature-look-blob.ts";
import type { Blob, BlobKind } from "./creature-look-blob.ts";
import { TEXT_LIMITS, textSays } from "./creature-look-text.ts";
import { SCRIBBLE_KINDS, SCRIBBLE_LIMITS, scribbleSays } from "./creature-look-scribble.ts";
import type { ScribbleKind } from "./creature-look-scribble.ts";

export { BLOB_KINDS, BLOB_LIMITS, HAIR_LIMITS, SCRIBBLE_KINDS, SCRIBBLE_LIMITS, TEXT_LIMITS };
export type { Blob, BlobKind, Hair, ScribbleKind };

/** Felt is the room's own material. Outline is flat colour with a coloured line round the figure. */
export const CREATURE_LOOKS = ["felt", "outline"] as const;
export type CreatureLookName = (typeof CREATURE_LOOKS)[number];

/** What a flat part, or a mark drawn on one, is cut as. */
export const FLAT_SHAPES = ["disc", "box", "ring", "arc", "star", "heart", "drop", "moon", "poly", "pixels", "voxels", "text", "scribble"] as const;
export type FlatShape = (typeof FLAT_SHAPES)[number];

/**
 * How a flat part lies: across the creature, along its side, level, always turned to whoever looks, or standing
 * up and turning round its own height to face whoever looks, as a cut-out on a stand does.
 */
export const FLAT_FACINGS = ["front", "side", "up", "viewer", "upright"] as const;
export type FlatFacing = (typeof FLAT_FACINGS)[number];

export const LOOK_LIMITS = { flats: 12, marks: 16, path: 32, grid: 16, inks: 8, trail: 12, anchor: 16, frames: 8, layers: 16, swarms: 4, motes: 160, colours: 6 } as const;

/**
 * How the motes of a swarm move. `orbit`: round the middle on rings, as round a nucleus or a halo of beads.
 * `flock`: a murmuration, one long cloud that stretches, folds and turns. `rise`: up from the middle and gone, as
 * sparks, bubbles or a flame. `drift`: wandering in the air about the middle, as dust, snow or fireflies.
 */
export const SWARM_KINDS = ["orbit", "flock", "rise", "drift"] as const;
export type SwarmKind = (typeof SWARM_KINDS)[number];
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
  /** A picture in squares: one string a row, one character a square. `.` and space are empty. Text: the lines themselves. */
  rows?: string[];
  /** The colour of each character in `rows`. One not listed is the part's own colour. */
  inks?: Record<string, string>;
  /** Pixels only: more pictures after `rows`, each a list of rows, shown one after another `fps` times a second. */
  frames?: string[][];
  fps?: number;
  /** Voxels: a picture in cubes, as slices from front to back, each a list of rows as `rows` is. */
  layers?: string[][];
  /** Text: colour by place, rows as `rows` are, each character naming an ink. */
  tints?: string[];
  /** Text and scribbles: how heavy the pen is, 1 being usual. */
  bold?: number;
  /** A scribble: what the pen does, how many ovals or strokes, and the colours it takes in turn along the line. */
  scribble?: ScribbleKind;
  laps?: number;
  pens?: string[];
  /** A scribble: 0 drawn with care to 1 with none; which of the many it is; how many times it is drawn, shown in turn. */
  wild?: number;
  seed?: number;
  boil?: number;
  /** A scribble: each picture is the line a step further round. */
  roll?: boolean;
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
  /** Turns over and over about its own width, height and depth, in turns a second: a ring that wheels, a coin that flips. */
  tumble?: [number, number, number];
};

/**
 * A swarm: many small cut shapes that move by themselves about a middle, all facing whoever looks. Places and
 * sizes in the creature's units. Each mote takes the next of `colours`.
 */
export type Swarm = ShapeSays & {
  kind: SwarmKind;
  at: string;
  pos: [number, number, number];
  count: number;
  shape: FlatShape;
  size: [number, number];
  colours: string[];
  /** How far from the middle it goes, each way. */
  reach: [number, number, number];
  /** How fast, 1 being its usual pace. Under nought it runs backwards: what rises falls, as rain does. */
  speed: number;
  /**
   * Orbit: how many rings the motes are shared over, and how far each ring is tipped from level, in degrees.
   * Rise: `tilt` is how far it fans out as it climbs; 0 narrows like a flame, 30 opens a little, 60 opens wide.
   */
  rings: number;
  tilt: number;
  /** How hard each mote beats like a wing, 0 to 1. */
  flap: number;
  /** Turns in its own plane, in turns a second. */
  spin: number;
  line: boolean;
  thick: number;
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
  /** The solids are not drawn: the figure is its flat parts and swarms alone, as a flock is or a face on nothing. */
  bare?: boolean;
  swarms?: Swarm[];
  /** Locks that grow from a head and are simulated: they swing, trail and settle back. */
  hair?: Hair[];
  /** Balls that move by themselves and melt into one surface: a cloud, water, wax. */
  blobs?: Blob[];
};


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
    const frames = c.list(r.frames, LOOK_LIMITS.frames - 1, `${where}.frames`).map((f) => c.list(f, LOOK_LIMITS.grid, `${where}.frames`).map((row) => (typeof row === "string" ? row.slice(0, LOOK_LIMITS.grid) : "")));
    if (frames.length) {
      says.frames = frames;
      says.fps = c.number(r.fps, 0.5, 24, 6, `${where}.fps`);
    }
  }
  if (shape === "voxels") {
    const layers = c.list(r.layers, LOOK_LIMITS.layers, `${where}.layers`).map((l) => c.list(l, LOOK_LIMITS.grid, `${where}.layers`).map((row) => (typeof row === "string" ? row.slice(0, LOOK_LIMITS.grid) : "")));
    says.layers = layers.some((l) => l.some((row) => /[^. ]/.test(row))) ? layers : [["x"]];
    if (says.layers !== layers) c.said(`${where}.layers`, "no cubes, one used");
    const inks: Record<string, string> = {};
    for (const [k, v] of Object.entries(c.object(r.inks)).slice(0, LOOK_LIMITS.inks)) if (k.length === 1 && k !== "." && k !== " ") inks[k] = c.colour(v, LOOK_DEFAULTS.ink, `${where}.inks.${k}`);
    says.inks = inks;
  }
  if (shape === "text") Object.assign(says, textSays(c, r, where, LOOK_DEFAULTS.ink));
  if (shape === "scribble") Object.assign(says, scribbleSays(c, r, where, LOOK_DEFAULTS.ink));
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
  if (r.tumble !== undefined) {
    const tumble = c.numbers(r.tumble, 3, -2, 2, 0, `${where}.tumble`);
    if (tumble.some((v) => v !== 0)) part.tumble = tumble;
  }
  return part;
}

function swarm(c: Clamper, raw: unknown, where: string, anchors: readonly string[] | undefined): Swarm {
  const r = c.object(raw);
  let shape = c.oneOf(r.shape, FLAT_SHAPES, "disc", `${where}.shape`);
  if (shape === "voxels") {
    c.said(`${where}.shape`, "a mote is flat, pixels used");
    shape = "pixels";
  }
  let at = typeof r.at === "string" && /^[a-zA-Z]{1,16}$/.test(r.at) ? r.at : "body";
  if (anchors && !anchors.includes(at)) at = "body";
  if (r.at !== undefined && at !== r.at) c.said(`${where}.at`, "not an anchor, body used");
  const colours = c.list(r.colours, LOOK_LIMITS.colours, `${where}.colours`).map((v, i) => c.colour(v, LOOK_DEFAULTS.ink, `${where}.colours[${i}]`));
  return {
    kind: c.oneOf(r.kind, SWARM_KINDS, "drift", `${where}.kind`),
    at,
    pos: c.numbers(r.pos, 3, -3, 3, 0, `${where}.pos`),
    count: Math.round(c.number(r.count, 1, LOOK_LIMITS.motes, 12, `${where}.count`)),
    shape,
    size: c.numbers(r.size, 2, 0.005, 1, 0.06, `${where}.size`),
    colours: colours.length ? colours : [LOOK_DEFAULTS.ink],
    reach: c.numbers(r.reach, 3, 0, 3, 0.5, `${where}.reach`),
    speed: c.number(r.speed, -4, 4, 1, `${where}.speed`),
    rings: Math.round(c.number(r.rings, 1, 6, 1, `${where}.rings`)),
    tilt: c.number(r.tilt, -90, 90, 0, `${where}.tilt`),
    flap: c.number(r.flap, 0, 1, 0, `${where}.flap`),
    spin: c.number(r.spin, -2, 2, 0, `${where}.spin`),
    line: r.line !== false,
    thick: c.number(r.thick, 0.004, 1, LOOK_DEFAULTS.thick, `${where}.thick`),
    ...shapeSays(c, r, shape, where),
  };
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
  if (r.bare === true) look.bare = true;
  const swarms = c.list(r.swarms, LOOK_LIMITS.swarms, "look.swarms").map((s, i) => swarm(c, s, `look.swarms[${i}]`, anchors));
  if (swarms.length) look.swarms = swarms;
  const hairs = c.list(r.hair, HAIR_LIMITS.sets, "look.hair").map((h, i) => hair(c, h, `look.hair[${i}]`, anchors, LOOK_DEFAULTS.ink));
  if (hairs.length) look.hair = hairs;
  const blobs = c.list(r.blobs, BLOB_LIMITS.sets, "look.blobs").map((b, i) => blob(c, b, `look.blobs[${i}]`, anchors, LOOK_DEFAULTS.ink));
  if (blobs.length) look.blobs = blobs;
  return { look, fixed };
}

/** Brings anything into a look that can be drawn. Never refuses. */
export function clampLook(raw: unknown, anchors?: readonly string[]): CreatureLook {
  return checkLook(raw, anchors).look;
}
