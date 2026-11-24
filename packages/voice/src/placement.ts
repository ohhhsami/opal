// Where a new card goes. The model never sends coordinates; the page decides from measured sizes.
export type Point = { x: number; y: number };
export type Size = { w: number; h: number };
export type Rect = Point & Size;
export type PlacedCard = Rect & { id: string };
export type Side = "right" | "left" | "below" | "above";
export type Pointer = Point & { at: number };

export const GAP = 56;
export const STEP = 48;
/** Space kept between cards that are not deliberately side by side. */
export const CLEAR = 16;
export const POINTER_MS = 1500;
const MAX_STEPS = 400;

export const overlaps = (a: Rect, b: Rect, clear = 0): boolean =>
  a.x < b.x + b.w + clear && b.x < a.x + a.w + clear && a.y < b.y + b.h + clear && b.y < a.y + a.h + clear;

const free = (rect: Rect, cards: Rect[], clear: number): boolean => !cards.some((c) => overlaps(rect, c, clear));

/** Beside the anchor with a 56 px gap, stepping 48 px along it until nothing overlaps. */
export function placeBeside(size: Size, anchor: Rect, side: Side, cards: Rect[]): Point {
  const start: Point =
    side === "right" ? { x: anchor.x + anchor.w + GAP, y: anchor.y }
    : side === "left" ? { x: anchor.x - GAP - size.w, y: anchor.y }
    : side === "below" ? { x: anchor.x, y: anchor.y + anchor.h + GAP }
    : { x: anchor.x, y: anchor.y - GAP - size.h };
  const along: Point = side === "right" || side === "left" ? { x: 0, y: STEP } : { x: STEP, y: 0 };
  for (let i = 0; i < MAX_STEPS; i++) {
    const at = { x: start.x + along.x * i, y: start.y + along.y * i };
    if (free({ ...at, ...size }, cards, CLEAR)) return at;
  }
  return start;
}

/** Centred on a point, searching outward in rings until nothing overlaps. */
export function placeAround(size: Size, centre: Point, cards: Rect[]): Point {
  const origin = { x: centre.x - size.w / 2, y: centre.y - size.h / 2 };
  for (let ring = 0; ring < MAX_STEPS; ring++) {
    const spots: Point[] = [];
    for (let i = -ring; i <= ring; i++) {
      for (let j = -ring; j <= ring; j++) if (Math.max(Math.abs(i), Math.abs(j)) === ring) spots.push({ x: i * STEP, y: j * STEP });
    }
    spots.sort((a, b) => a.x * a.x + a.y * a.y - (b.x * b.x + b.y * b.y));
    for (const s of spots) {
      const at = { x: origin.x + s.x, y: origin.y + s.y };
      if (free({ ...at, ...size }, cards, CLEAR)) return at;
    }
  }
  return origin;
}

/**
 * Left to right in rows, like words on a line: beside the newest card while the row has room, otherwise at the
 * start of a new row beneath everything. So a wide canvas fills across before it grows down.
 */
export function placeFlow(size: Size, cards: Rect[], maxWidth: number): Point {
  const left = Math.min(...cards.map((c) => c.x));
  const last = cards[cards.length - 1]!;
  const beside = { x: last.x + last.w + GAP, y: last.y };
  if (beside.x + size.w - left <= maxWidth && free({ ...beside, ...size }, cards, CLEAR)) return beside;
  return { x: left, y: Math.max(...cards.map((c) => c.y + c.h)) + GAP };
}

export type PlaceRequest = {
  /** Measured from the content. */
  size: Size;
  cards: PlacedCard[];
  nextTo?: string;
  side?: Side;
  /** The last pointer position on the canvas, and when it was seen. */
  pointer?: Pointer | null;
  now: number;
  /** The visible part of the canvas, in canvas coordinates. */
  view: Rect;
};

/** The top-left corner for a new card. */
export function place(request: PlaceRequest): Point {
  const { size, cards, pointer, now, view } = request;
  const anchor = request.nextTo ? cards.find((c) => c.id === request.nextTo) : undefined;
  if (anchor) return placeBeside(size, anchor, request.side ?? "right", cards.filter((c) => c !== anchor));
  const fresh = pointer && now - pointer.at <= POINTER_MS;
  if (fresh) return placeAround(size, pointer, cards);
  // The first card goes to the middle of what is visible. The rest flow on from it.
  return cards.length ? placeFlow(size, cards, Math.max(900, view.w)) : placeAround(size, { x: view.x + view.w / 2, y: view.y + view.h / 2 }, cards);
}

/** How far to pan the view so the card is visible. Zero when it already is. */
export function revealPan(view: Rect, card: Rect, margin = 24): Point {
  const shift = (start: number, length: number, from: number, size: number): number => {
    if (size + margin * 2 > length || from - margin < start) return from - margin - start;
    if (from + size + margin > start + length) return from + size + margin - (start + length);
    return 0;
  };
  return { x: shift(view.x, view.w, card.x, card.w), y: shift(view.y, view.h, card.y, card.h) };
}
