// How large the words on a thing are, and the least each kind of thing can be.
import type { BoardItem } from "@egg/schema";

export const FONT = { s: 14, m: 18, l: 26, xl: 40 } as const;
/** The words' size in pixels: the one a dragged corner left, else the named size. */
export const fontOf = (i: Pick<BoardItem, "font" | "size">): number => i.font ?? FONT[i.size ?? "m"];

/** Smaller than this, a thing can no longer be read or taken hold of. */
export const LEAST: Record<BoardItem["kind"], { w: number; h: number }> = {
  note: { w: 72, h: 72 }, text: { w: 40, h: 16 }, shape: { w: 16, h: 16 }, section: { w: 120, h: 80 }, table: { w: 120, h: 48 }, badge: { w: 16, h: 16 }, sticker: { w: 16, h: 16 },
};
