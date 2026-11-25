// The arithmetic of the small map: the box around everything, and how the canvas is scaled into the map.
import type { Rect } from "@egg/voice";

/** A point on the canvas `c` is drawn on the map at `(c - x) * k`, and so for y. */
export type MapFit = { k: number; x: number; y: number };

export function union(rects: readonly (Rect | null | undefined)[]): Rect | null {
  const all = rects.filter((r): r is Rect => !!r && r.w >= 0 && r.h >= 0);
  if (!all.length) return null;
  const x = Math.min(...all.map((r) => r.x)), y = Math.min(...all.map((r) => r.y));
  return { x, y, w: Math.max(...all.map((r) => r.x + r.w)) - x, h: Math.max(...all.map((r) => r.y + r.h)) - y };
}

/** Fits a part of the canvas into a map of `w` by `h`, whole and centred, with a little room around it. */
export function fitMap(world: Rect, w: number, h: number, pad = 6): MapFit {
  const k = Math.min((w - pad * 2) / Math.max(1, world.w), (h - pad * 2) / Math.max(1, world.h));
  return { k, x: world.x - (w / k - world.w) / 2, y: world.y - (h / k - world.h) / 2 };
}

/** The point of the canvas under a point of the map. */
export const fromMap = (f: MapFit, mx: number, my: number) => ({ x: mx / f.k + f.x, y: my / f.k + f.y });

/** The part of the canvas in view, from its pan and zoom and its size on screen. */
export const seen = (pan: { x: number; y: number }, zoom: number, view: { w: number; h: number }): Rect => ({ x: -pan.x / zoom, y: -pan.y / zoom, w: view.w / zoom, h: view.h / zoom });
