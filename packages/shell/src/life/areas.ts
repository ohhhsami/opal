// Where the hatchlings live at room level: a pen to play in, a nest to sleep in, a board to work at.
// Floor coordinates: x to the right, z toward the camera.

export type Areas = {
  /** How far to either side these areas spread. */
  reach: number;
  /** The play pen: an ellipse on the floor. */
  pen: { x: number; z: number; rx: number; rz: number };
  /** The nest: a round bed. */
  nest: { x: number; z: number; r: number };
  /** The whiteboard: its centre, and its size. It leans back to face the camera squarely. */
  board: { x: number; y: number; z: number; w: number; h: number };
  /** A springy pad in the pen. */
  pad: { x: number; z: number; r: number };
};

/** The areas for a room whose floor can be seen `reach` to either side of the middle. */
export function areasFor(reach: number): Areas {
  const r = Math.round(Math.min(3.6, Math.max(1.9, reach)) * 20) / 20;
  const rx = Math.max(1.05, r - 1.25);
  return {
    reach: r,
    pen: { x: 0, z: 1, rx, rz: 1.2 },
    nest: { x: -(r - 0.5), z: -0.85, r: 0.46 },
    board: { x: r - 0.85, y: 1.02, z: -1.1, w: 1.7, h: 1.12 },
    pad: { x: -rx * 0.62, z: 0.4, r: 0.3 },
  };
}

/** Where the k-th sleeper lies: the first in the nest, the rest close around it. */
export function nestSpot(a: Areas, k: number): { x: number; z: number; y: number } {
  if (k === 0) return { x: a.nest.x, z: a.nest.z, y: 0.09 };
  const angle = 0.5 + (k - 1) * 1.15;
  return { x: a.nest.x + Math.cos(angle) * 0.82, z: a.nest.z + Math.sin(angle) * 0.6, y: 0 };
}

/** How high the step at the board is: for one who walks, and for one who flies and is taller. */
export const STEP = { walker: 0.32, flyer: 0.16 };
/** Which way one at the board faces: square to it, turned a little so its pen hand shows. */
export const AT_BOARD = Math.PI - 0.5;

/** Where the k-th worker stands: on a step under the board's near end, pen to it, clear of the lines. Later ones to its left. */
export function deskSpot(a: Areas, k: number): { x: number; z: number } {
  return { x: a.board.x - a.board.w / 2 + 0.26 - k * 0.52, z: a.board.z + 0.44 };
}

/** A table set out for hatchlings who are talking: where it stands, how big, and which of its looks it has. */
export type Table = { id: string; x: number; z: number; r: number; look: number };

/**
 * Where a table can stand, never in the pen: behind it, between the nest and the board, or on the open floor in
 * front of the board. Which place a talk gets, and what its table looks like, follow from the talk itself, so
 * they differ from talk to talk. There is room for two tables at once.
 */
export function tableFor(a: Areas, id: string, taken: Table[]): Table {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619);
  h >>>= 0;
  const places = [
    { x: (a.nest.x + 1.25 + a.board.x - a.board.w / 2 - 1.3) / 2, z: a.pen.z - a.pen.rz - 1.02 },
    { x: a.board.x + 0.3, z: a.board.z + 1.05 },
  ];
  const free = places.filter((p) => !taken.some((t) => Math.hypot(t.x - p.x, t.z - p.z) < 1.3));
  const p = (free.length ? free : places)[(h >>> 12) % (free.length || places.length)]!;
  return { id, x: p.x + (((h >>> 8) % 100) / 100 - 0.5) * 0.16, z: p.z - ((h >>> 16) % 100) / 700, r: 0.34, look: (h >>> 4) % 8 };
}
export const TABLES = 2;

/** Where the k-th of n sits at a table: round the far side and the ends, so their faces are seen. */
export function seatAt(t: Table, k: number, n: number): { x: number; z: number } {
  const ring = t.r + 0.3 + Math.max(0, n - 4) * 0.09;
  const angle = n === 1 ? Math.PI / 2 : Math.PI * (-0.12 + (1.24 * k) / (n - 1));
  return { x: t.x + Math.cos(angle) * ring * 1.08, z: t.z - Math.sin(angle) * ring * 0.86 };
}

/** A point pulled back inside the pen, `margin` from its edge. */
export function inPen(a: Areas, x: number, z: number, margin = 0.15): { x: number; z: number } {
  const rx = a.pen.rx - margin;
  const rz = a.pen.rz - margin;
  const dx = (x - a.pen.x) / rx;
  const dz = (z - a.pen.z) / rz;
  const d = Math.hypot(dx, dz);
  return d <= 1 ? { x, z } : { x: a.pen.x + (dx / d) * rx, z: a.pen.z + (dz / d) * rz };
}
