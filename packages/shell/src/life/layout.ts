// The room as it fills up (plan/22-room-life.md, "When the room fills up"). The back row runs left to right: the
// bean bags, a TV for each hatchling whose computer in the cloud is at work, and the boards, a new one to the right
// when one is full. Tables for talks stand left of the pen, each new one further left. When the whole is wider
// than the window shows, the camera pans and draws back to fit, up to ZOOM_MAX; past that, each area has a ceiling.
import { BAG, bagsThatFit, nestFor, WAYS } from "./areas.ts";
import type { Areas } from "./areas.ts";

/** A TV and console: how far apart they stand, how big, and where its hatchling sits in front of it. */
export const TV = { pitch: 0.8, w: 0.6, h: 0.38, stand: 0.3, back: 0.55, seat: 0.05 };
/**
 * A phone booth: how wide and deep, how tall to its roof, and how far apart they stand. They stand right of the pen,
 * near you, each new one further right, and the hatchling stands inside facing you.
 */
export const BOOTH = { w: 0.56, d: 0.46, h: 0.8, pitch: 0.85, gap: 0.62, z: 0.8 };
/** Hatchlings at one board: one under each end. */
export const PER_BOARD = 2;
export const BOARD_LINES = 6;
const BOARD_GAP = 0.45;
/** Tables alternate between a row nearer the back and one nearer you, so each new one is only this much further left. They are walked to from the pen. */
const TABLE_PITCH = 1.35;
const TABLE_ROWS = [-0.5, 1.1];
/** How much of a table and the hatchlings round it stands out from its middle. */
const TABLE_REACH = 0.85;
export const LIMITS = { tvs: 8, boards: 4, tables: 4, booths: 3, bags: BAG.max } as const;
/** How far back the camera may draw to fit the room, as a multiple of where it stands with the room empty. */
export const ZOOM_MAX = 1.6;

/** `bags` is how many bean bags are wanted: one for each hatchling, between the fewest and the most there may be. */
export type Want = { tvs: number; workers: number; lines: number; tables: number; booths?: number; bags?: number };
export type BoardPlace = { x: number; y: number; z: number; w: number; h: number };
export type Layout = {
  /** Each TV's place on the floor, and where its hatchling sits. As many as are given a TV. */
  tvs: { x: number; z: number; seat: { x: number; z: number } }[];
  boards: BoardPlace[];
  /** Where the k-th table stands. */
  tables: { x: number; z: number }[];
  /** Where the k-th phone booth stands. Its hatchling stands at its middle. */
  booths: { x: number; z: number }[];
  /** The bean bags: where the cluster lies now, and how many. */
  nest: Areas["nest"];
  /** Where the camera centres on the floor, and how far it draws back. */
  view: { cx: number; zoom: number };
};

const clampN = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n));

/** Boards wanted for this many at work and this many lines: enough for both, one at least. */
export const boardsFor = (workers: number, lines: number): number => Math.max(1, Math.ceil(workers / PER_BOARD), Math.ceil(lines / BOARD_LINES));

/**
 * Lays out the room for what is wanted. `seen` is how far to either side the window shows with the camera where
 * it stands for an empty room. What does not fit even drawn back as far as it may go is cut: tables first, then
 * bean bags down to the fewest, then boards, then TVs, never below one board.
 */
export function arrange(a: Areas, want: Want, seen: number): Layout {
  let n = {
    tvs: clampN(want.tvs, 0, LIMITS.tvs),
    boards: clampN(boardsFor(want.workers, want.lines), 1, LIMITS.boards),
    tables: clampN(want.tables, 0, LIMITS.tables),
    booths: clampN(want.booths ?? 0, 0, LIMITS.booths),
    // As many bean bags as fit in the back row before anything has to move for them.
    bags: clampN(want.bags ?? BAG.min, BAG.min, bagsThatFit(a)),
  };
  for (;;) {
    const out = place(a, n, seen);
    if (out.view.zoom <= ZOOM_MAX + 1e-6) return out;
    if (n.tables > 1) n = { ...n, tables: n.tables - 1 };
    else if (n.booths > 1) n = { ...n, booths: n.booths - 1 };
    else if (n.bags > BAG.min) n = { ...n, bags: n.bags - 1 };
    else if (n.boards > 1) n = { ...n, boards: n.boards - 1 };
    else if (n.tvs > 1) n = { ...n, tvs: n.tvs - 1 };
    else if (n.tables > 0) n = { ...n, tables: 0 };
    else return out;
  }
}

function place(a: Areas, n: { tvs: number; boards: number; tables: number; booths: number; bags: number }, seen: number): Layout {
  const back = a.pen.z - a.pen.rz;
  const half = (n.tvs * TV.pitch) / 2;
  const tvs = Array.from({ length: n.tvs }, (_, k) => {
    const x = (k - (n.tvs - 1) / 2) * TV.pitch;
    return { x, z: back - TV.back, seat: { x, z: back + TV.seat } };
  });
  // TVs take the middle of the back row: the bean bags give way to the left, with the way round them kept
  // clear, and the boards to the right.
  const home = nestFor(a.reach, n.bags);
  const nest = { ...home, x: n.tvs ? Math.min(home.x, -(half + home.r + WAYS.room - 0.1)) : home.x };
  const first = Math.max(a.board.x, half + 0.35 + a.board.w / 2);
  const boards = Array.from({ length: n.boards }, (_, i) => ({ ...a.board, x: first + i * (a.board.w + BOARD_GAP) }));
  const table0 = -(a.pen.rx + 0.8);
  const tables = Array.from({ length: n.tables }, (_, k) => ({ x: table0 - k * TABLE_PITCH, z: a.pen.z + TABLE_ROWS[k % 2]! }));
  const booth0 = a.pen.x + a.pen.rx + BOOTH.gap;
  const booths = Array.from({ length: n.booths }, (_, k) => ({ x: booth0 + k * BOOTH.pitch, z: a.pen.z + BOOTH.z }));
  const last = boards[boards.length - 1]!;
  const minX = Math.min(nest.x - nest.r, -(a.pen.rx + 0.3), ...tables.map((t) => t.x - TABLE_REACH));
  const maxX = Math.max(last.x + last.w / 2, a.pen.rx + 0.3, ...booths.map((b) => b.x + BOOTH.w / 2 + 0.1));
  const wide = (maxX - minX) / 2;
  const zoom = Math.max(1, wide / seen);
  // When it all fits, the camera stays as near the middle as it can; when it does not, it centres on the whole.
  const cx = zoom > 1 ? (minX + maxX) / 2 : clampN(0, maxX - seen, minX + seen);
  return { tvs, boards, tables, booths, nest, view: { cx, zoom } };
}

/**
 * Where the k-th at work stands: under the near end of its board, then under the far end, then the next board.
 * Past the last board's steps they wait on the floor in front of it. `step` is false there.
 */
export function workSpot(boards: BoardPlace[], k: number): { x: number; z: number; step: boolean } {
  const i = Math.floor(k / PER_BOARD);
  const b = boards[i];
  if (b) {
    const end = k % PER_BOARD === 0 ? -1 : 1;
    return { x: b.x + end * (b.w / 2 - 0.26), z: b.z + 0.44, step: true };
  }
  const last = boards[boards.length - 1]!;
  const j = k - boards.length * PER_BOARD;
  return { x: last.x - 0.5 + (j % 3) * 0.5, z: last.z + 1.05 + Math.floor(j / 3) * 0.5, step: false };
}

/** Which board the k-th at work stands at, or null past the last board's steps. */
export const boardOfWorker = (boards: number, k: number): number | null => (Math.floor(k / PER_BOARD) < boards ? Math.floor(k / PER_BOARD) : null);

/**
 * The lines dealt out to the boards: each board first lists the work of those at its steps, then the rest fill the
 * boards in order, the first first. What is left over goes on the last board, where it shows as a number.
 */
export function deal<R extends { who: string; now?: boolean }>(rows: R[], boards: number, boardOf: (who: string) => number | null): R[][] {
  const out: R[][] = Array.from({ length: Math.max(1, boards) }, () => []);
  const rest: R[] = [];
  for (const r of rows) {
    const b = r.now ? boardOf(r.who) : null;
    if (b !== null && b < out.length) out[b]!.push(r);
    else rest.push(r);
  }
  for (const r of rest) (out.find((b) => b.length < BOARD_LINES) ?? out[out.length - 1]!).push(r);
  return out;
}
