// Moving and resizing what is picked. Eight handles sit on the box around the set: a side changes one
// measure, a corner both, each on its own. Shift keeps the proportions. Things that are round by nature keep
// theirs always; words alone grow with a corner and wrap with a side.
import type { BoardItem } from "@egg/schema";
import { fontOf, LEAST } from "./look.ts";

export type Box = { x: number; y: number; w: number; h: number };
/** How the picked set is being moved or resized right now, before it is kept: scaled about (ox, oy), then moved. */
export type Live = { dx: number; dy: number; kx: number; ky: number; ox: number; oy: number };
export const STILL: Live = { dx: 0, dy: 0, kx: 1, ky: 1, ox: 0, oy: 0 };

export const HANDLES = ["nw", "n", "ne", "e", "se", "s", "sw", "w"] as const;
export type Handle = (typeof HANDLES)[number];
export type Kind = BoardItem["kind"] | "ink" | "card";
const corner = (h: Handle) => h.length === 2;
const round = (k: Kind) => k === "badge" || k === "sticker";

/** A point moved and resized as the picked set is being. */
export const apply = (l: Live, x: number, y: number): [number, number] => [l.ox + (x - l.ox) * l.kx + l.dx, l.oy + (y - l.oy) * l.ky + l.dy];
export const transformOf = (l: Live | null): string | undefined => (l ? `translate(${l.dx} ${l.dy}) translate(${l.ox} ${l.oy}) scale(${l.kx} ${l.ky}) translate(${-l.ox} ${-l.oy})` : undefined);
/** A thing's box as it is shown while being moved or resized. */
export const liveBox = (b: Box, live: Live | null): Box => { if (!live) return b; const [x1, y1] = apply(live, b.x, b.y), [x2, y2] = apply(live, b.x + b.w, b.y + b.h); return { x: x1, y: y1, w: x2 - x1, h: y2 - y1 }; };
export const even = (l: Live) => Math.abs(l.kx - l.ky) < 1e-6;
export const scaled = (l: Live) => l.kx !== 1 || l.ky !== 1;

/** The handles a picked set has. Cards take their size from their content, so cards alone have none. */
export function handlesFor(kinds: readonly Kind[]): Handle[] {
  const things = kinds.filter((k) => k !== "card");
  if (!things.length) return [];
  if (things.every(round)) return HANDLES.filter(corner);
  if (things.every((k) => k === "text")) return HANDLES.filter((h) => h !== "n" && h !== "s");
  return [...HANDLES];
}

/** Whether this handle keeps the set's proportions without Shift: always for round things, at a corner for words alone. */
export function keeps(kinds: readonly Kind[], handle: Handle): boolean {
  const things = kinds.filter((k) => k !== "card");
  return things.length > 0 && (things.every(round) || (corner(handle) && things.every((k) => k === "text")));
}

/** The resize a handle makes when it is dragged to a point: the opposite side or corner stays where it is. */
export function scaleFrom(handle: Handle, box: Box, at: { x: number; y: number }, keep: boolean): Live {
  const west = handle.includes("w"), east = handle.includes("e"), north = handle.includes("n"), south = handle.includes("s");
  const wide = box.w >= 1, tall = box.h >= 1;
  let kx = !wide ? 1 : east ? (at.x - box.x) / box.w : west ? (box.x + box.w - at.x) / box.w : 1;
  let ky = !tall ? 1 : south ? (at.y - box.y) / box.h : north ? (box.y + box.h - at.y) / box.h : 1;
  let ox = west ? box.x + box.w : box.x, oy = north ? box.y + box.h : box.y;
  // Never through itself and out the other side: it stops at a few pixels.
  const within = (k: number, size: number) => Math.max(Math.min(1, 8 / Math.max(size, 1)), Math.min(20, k));
  kx = within(kx, box.w); ky = within(ky, box.h);
  if (keep) {
    const k = corner(handle) ? Math.max(kx, ky) : east || west ? kx : ky;
    kx = wide ? k : 1; ky = tall ? k : 1;
    // A side that keeps proportions grows evenly about the middle of the other measure.
    if (!corner(handle)) { if (east || west) oy = box.y + box.h / 2; else ox = box.x + box.w / 2; }
  }
  return { dx: 0, dy: 0, kx, ky, ox, oy };
}

/** One thing as it is kept after a move or a resize. */
export function resized(i: BoardItem, l: Live): BoardItem {
  const b = liveBox(i, l);
  const at = (x: number, y: number, w: number, h: number): BoardItem => ({ ...i, x: Math.round(x), y: Math.round(y), w: Math.round(Math.max(LEAST[i.kind].w, w)), h: Math.round(Math.max(LEAST[i.kind].h, h)) });
  if (!scaled(l)) return at(b.x, b.y, i.w, i.h);
  // A badge or a sticker stays round, about its own middle.
  if (round(i.kind)) { const k = l.kx === 1 ? l.ky : l.ky === 1 ? l.kx : Math.min(l.kx, l.ky), s = Math.max(16, i.w * k); return at(b.x + b.w / 2 - s / 2, b.y + b.h / 2 - s / 2, s, s); }
  // Words alone: resized evenly, the words grow; wider or narrower, they wrap, and their height follows them.
  if (i.kind === "text") {
    if (!even(l)) return at(b.x, b.y, b.w, i.h);
    return { ...at(b.x, b.y, b.w, b.h), font: Math.max(6, Math.min(400, Math.round(fontOf(i) * l.kx * 10) / 10)) };
  }
  return at(b.x, b.y, b.w, b.h);
}
