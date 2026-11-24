import type { RoomObject } from "./types.ts";

const cache = new Map<string, Promise<string | null>>();

/** The SVG text of one outline icon by name, fetched on first use. Null when there is no such icon. */
export function loadIconSvg(name: string): Promise<string | null> {
  let hit = cache.get(name);
  if (!hit) {
    hit = import("./iconFiles.ts").then((m) => m.loadFile(name)).catch(() => null);
    cache.set(name, hit);
  }
  return hit;
}

export const iconFor = (o: RoomObject): string => o.icon ?? (o.kind === "egg" ? "egg" : o.kind === "hatchling" ? "bird" : "box");
