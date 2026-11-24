import type { RoomObject } from "./types.ts";

/** One icon as a solid shape: the grid it is drawn on and the SVG markup inside it. */
export type IconArt = { grid: number; paths: string };

const cache = new Map<string, Promise<IconArt | null>>();

/** The filled form of one icon by name, fetched on first use. Null when there is no such icon. */
export function loadIcon(name: string): Promise<IconArt | null> {
  let hit = cache.get(name);
  if (!hit) {
    hit = import("./iconShapes.ts").then((m) => m.ICON_SHAPES[name]).then((shape) => (shape ? { grid: shape[0], paths: shape[1] } : null)).catch(() => null);
    cache.set(name, hit);
  }
  return hit;
}

/** The icon as SVG text. `attrs` is added to the root, for a size or a colour. */
export const iconSvg = ({ grid, paths }: IconArt, attrs = ""): string => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${grid} ${grid}" ${attrs}>${paths}</svg>`;

export const iconFor = (o: RoomObject): string => o.icon ?? (o.kind === "egg" ? "egg" : o.kind === "hatchling" ? "bird" : "box");
