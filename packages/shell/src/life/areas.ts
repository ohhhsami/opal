// Where the hatchlings live at room level: a pen to play in, bean bags to sleep on, a board to work at.
// Floor coordinates: x to the right, z toward the camera.

/** One carpet tile's side. The pen's floor is a whole number of them each way. */
export const TILE = 0.4;
/** How far the tiles run past where anyone at play goes, so whoever stands at the edge still stands on them. */
export const PEN_EDGE = 0.15;
/** A bean bag: how much floor it takes, how high one lies on it, and how few and how many there are. */
export const BAG = { r: 0.3, rest: 0.09, min: 4, max: 8 };

export type Areas = {
  /** How far to either side these areas spread. */
  reach: number;
  /** The pen: a rectangle of floor. `rx` is half its width and `rz` half its depth, as far as anyone at play goes. */
  pen: { x: number; z: number; rx: number; rz: number };
  /** The sleep area, a cluster of bean bags: its middle, half its width, and how many bags. */
  nest: { x: number; z: number; r: number; bags: number };
  /** The whiteboard: its centre, and its size. It leans back to face the camera squarely. */
  board: { x: number; y: number; z: number; w: number; h: number };
  /** A springy pad in the pen: a square, `r` from its middle to a side. */
  pad: { x: number; z: number; r: number };
};

/** The areas for a room whose floor can be seen `reach` to either side of the middle. */
export function areasFor(reach: number): Areas {
  const r = Math.round(Math.min(3.6, Math.max(1.9, reach)) * 20) / 20;
  // As wide as fits, on whole tiles.
  const rx = Math.floor((Math.max(1.05, r - 1.25) + PEN_EDGE) / (TILE / 2) + 1e-6) * (TILE / 2) - PEN_EDGE;
  const pen = { x: 0, z: 1, rx, rz: 1.25 };
  const board = { x: r - 0.85, y: 1.02, z: -1.1, w: 1.7, h: 1.12 };
  // The pad sits square where four tiles meet, left of the middle and toward the back, two tiles in at least: far
  // enough from the pen's sides for one to stand between it and them.
  const left = pen.x - rx - PEN_EDGE;
  const pad = { x: left + Math.max(2, Math.round((-rx * 0.62 - left) / TILE)) * TILE, z: pen.z - pen.rz - PEN_EDGE + 2 * TILE, r: 0.3 };
  return { reach: r, pen, nest: nestFor(r, BAG.min), board, pad };
}

/** The pen's floor as it is laid: the rectangle of tiles, its middle and its size. */
export function penFloor(a: Areas): { x: number; z: number; w: number; d: number } {
  return { x: a.pen.x, z: a.pen.z, w: (a.pen.rx + PEN_EDGE) * 2, d: (a.pen.rz + PEN_EDGE) * 2 };
}

/**
 * Where each bean bag lies, from the cluster's left edge and its middle front to back: two loose rows, the back
 * one set between those in front. Each is turned its own way, is its own size and takes its own colour.
 */
const BAGS = [
  { dx: 0.02, dz: 0.3, turn: 0.4, size: 1.04 }, { dx: 0.37, dz: -0.27, turn: -0.9, size: 0.94 },
  { dx: 0.67, dz: 0.26, turn: -0.3, size: 0.97 }, { dx: 1.02, dz: -0.31, turn: 1.3, size: 1.06 },
  { dx: 1.32, dz: 0.31, turn: 0.8, size: 1.02 }, { dx: 1.66, dz: -0.25, turn: -0.5, size: 0.95 },
  { dx: 1.96, dz: 0.27, turn: -1.2, size: 1 }, { dx: 2.3, dz: -0.29, turn: 0.2, size: 1.05 },
];
const clusterWidth = (bags: number) => BAGS[Math.min(BAGS.length, Math.max(1, bags)) - 1]!.dx + BAG.r * 2;

/** How many bean bags fit between the left of what can be seen and the board where it first stands, with room to walk round them. */
export function bagsThatFit(a: Areas): number {
  const room = a.board.x - a.board.w / 2 - WAYS.room + a.reach - 0.04;
  let n = BAG.min;
  while (n < BAG.max && clusterWidth(n + 1) <= room) n++;
  return n;
}

/** The sleep area for this many bean bags: back left, its left edge where the floor stops being seen. */
export function nestFor(reach: number, bags: number): Areas["nest"] {
  const n = Math.min(BAG.max, Math.max(BAG.min, bags));
  const r = clusterWidth(n) / 2;
  // Far enough back that the way along their front passes behind whoever sits at a table.
  return { x: -(reach - 0.04) + r, z: -1.5, r, bags: n };
}

export type BagSpot = { x: number; z: number; turn: number; size: number; look: number };

/** Each bean bag of the cluster, on the floor. */
export function bagsOf(nest: Areas["nest"]): BagSpot[] {
  const left = nest.x - nest.r + BAG.r;
  return BAGS.slice(0, nest.bags).map((b, look) => ({ x: left + b.dx, z: nest.z + b.dz, turn: b.turn, size: b.size, look }));
}

/** Where a sleeper lies: sunk a little into the k-th bean bag, or past the last of them on the floor well behind. */
export function nestSpot(a: Areas, k: number): { x: number; z: number; y: number } {
  const bag = bagsOf(a.nest)[k];
  if (bag) return { x: bag.x, z: bag.z, y: BAG.rest * bag.size };
  const j = k - a.nest.bags;
  return { x: a.nest.x - a.nest.r + BAG.r + (j % 4) * 0.62, z: a.nest.z - 2 - Math.floor(j / 4) * 0.6, y: 0 };
}

/**
 * The ways round the bean bags, which lie too close for anyone to pass between two sleepers. `lane` is how far in
 * front of the cluster's middle, and behind it, one walks along it; `end` how far past its right end one walks
 * round it. Those leaving the back row keep `out` further off, so they pass those coming in. Each turn is aimed
 * `past` where it is made, so two who meet there are never both making for one spot. `room` is what all of it
 * takes at the right end.
 */
export const WAYS = { lane: 0.8, end: 0.35, out: 0.55, past: 0.3, room: 1.15 };
const NEAR_LANE = WAYS.lane - 0.12;

/**
 * Where one on its way to bed heads next: a bag in the front row is come to from the front and one in the back row
 * from behind, round the cluster's right end, then along the cluster until level with its bag, then straight in.
 */
export function wayToBed(nest: Areas["nest"], bed: { x: number; z: number }, from: { x: number; z: number }): { x: number; z: number } {
  const side = bed.z >= nest.z ? 1 : -1;
  const out = side * (from.z - nest.z);
  if (out > 0 && Math.abs(from.x - bed.x) < 0.1) return bed;
  // On its side of them, a place on the floor well behind is walked straight to.
  if (out > NEAR_LANE) return Math.abs(bed.z - nest.z) > WAYS.lane ? bed : { x: bed.x, z: nest.z + side * WAYS.lane };
  const end = nest.x + nest.r + WAYS.end;
  // Past the end, or on its own side but in among them: out to the way along its side. Else round the end.
  if (from.x > end - 0.15 || out > 0) return { x: Math.max(from.x, end), z: nest.z + side * (WAYS.lane + WAYS.past) };
  return { x: end + WAYS.past, z: nest.z - side * WAYS.lane };
}

/**
 * Where one getting up heads next to walk clear of the bean bags: from the front row straight out, from the back
 * row straight back, along behind and round the right end, outside those coming in. Null once it is in front of
 * them, with the way to the pen open.
 */
export function wayOut(nest: Areas["nest"], from: { x: number; z: number }): { x: number; z: number } | null {
  const end = nest.x + nest.r + WAYS.end + WAYS.out;
  const back = nest.z - WAYS.lane - WAYS.out;
  const dz = from.z - nest.z;
  if (dz > NEAR_LANE) return null;
  if (from.x >= end - 0.15) return { x: Math.max(from.x, end), z: nest.z + WAYS.lane + WAYS.past };
  if (dz >= 0) return { x: from.x, z: nest.z + WAYS.lane + WAYS.past };
  return from.z > back + 0.12 ? { x: from.x, z: back } : { x: end + WAYS.past, z: back };
}

/** How high the step at the board is: for one who walks, and for one who flies and is taller. */
export const STEP = { walker: 0.32, flyer: 0.16 };
/** Which way one at the board faces: square to it, turned a little so its pen hand shows. */
export const AT_BOARD = Math.PI - 0.5;

/** A table set out for hatchlings who are talking: where it stands, how big, and which of its looks it has. */
export type Table = { id: string; x: number; z: number; r: number; look: number };

/**
 * A table for a talk at the place the layout gives it (left of the pen: `layout.ts`). Its look, and a little of
 * where exactly it stands, follow from the talk itself, so tables differ from talk to talk.
 */
export function tableFor(id: string, at: { x: number; z: number }): Table {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619);
  h >>>= 0;
  return { id, x: at.x + (((h >>> 8) % 100) / 100 - 0.5) * 0.12, z: at.z - ((h >>> 16) % 100) / 700, r: 0.34, look: (h >>> 4) % 8 };
}

/** Where the k-th of n sits at a table: round the far side and the ends, so their faces are seen. */
export function seatAt(t: Table, k: number, n: number): { x: number; z: number } {
  const ring = t.r + 0.3 + Math.max(0, n - 4) * 0.09;
  const angle = n === 1 ? Math.PI / 2 : Math.PI * (-0.12 + (1.24 * k) / (n - 1));
  return { x: t.x + Math.cos(angle) * ring * 1.08, z: t.z - Math.sin(angle) * ring * 0.86 };
}

/** A point pulled back inside the pen, `margin` from its edges. */
export function inPen(a: Areas, x: number, z: number, margin = 0.15): { x: number; z: number } {
  const rx = a.pen.rx - margin;
  const rz = a.pen.rz - margin;
  const px = Math.min(a.pen.x + rx, Math.max(a.pen.x - rx, x));
  const pz = Math.min(a.pen.z + rz, Math.max(a.pen.z - rz, z));
  return px === x && pz === z ? { x, z } : { x: px, z: pz };
}

/** True for a point on the pen's floor, `margin` or more from its edges. */
export const onPen = (a: Areas, x: number, z: number, margin = 0): boolean => Math.abs(x - a.pen.x) <= a.pen.rx - margin + 1e-9 && Math.abs(z - a.pen.z) <= a.pen.rz - margin + 1e-9;

/** Which of the pen's edges a point is at, `margin` in: -1 or 1 each way for the near one, 0 for neither. */
export function penEdge(a: Areas, x: number, z: number, margin: number): { x: number; z: number } {
  const at = (v: number, mid: number, half: number) => (Math.abs(v - mid) >= half - margin - 1e-6 ? Math.sign(v - mid) : 0);
  return { x: at(x, a.pen.x, a.pen.rx), z: at(z, a.pen.z, a.pen.rz) };
}

/** A place in the pen picked evenly over its floor, `margin` from its edges. */
export function penSpot(a: Areas, rand: () => number, margin: number): { x: number; z: number } {
  return { x: a.pen.x + (rand() * 2 - 1) * (a.pen.rx - margin), z: a.pen.z + (rand() * 2 - 1) * (a.pen.rz - margin) };
}
