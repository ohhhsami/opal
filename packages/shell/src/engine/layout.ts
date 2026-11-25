import { Vector3 } from "three";
import type { RoomObject } from "../types.ts";

const PER_SIDE = 4;

/**
 * Floor positions at room level of what stands still. The egg stands front and centre. Tiles stand on an arc
 * behind it, in order from left to right, leaving the middle clear so nothing hides behind the egg.
 * Hatchlings are not placed here: they move about, and the room's life says where each one is.
 */
export function layoutObjects(objects: RoomObject[]): Map<string, Vector3> {
  const out = new Map<string, Vector3>();
  const egg = objects.find((o) => o.kind === "egg");
  const rest = objects.filter((o) => o !== egg && o.kind !== "hatchling");
  if (egg) out.set(egg.id, new Vector3(0, 0, rest.length ? 1.5 : 0.6));
  const perRow = PER_SIDE * 2;
  rest.forEach((o, i) => {
    const row = Math.floor(i / perRow);
    const inRow = Math.min(perRow, rest.length - row * perRow);
    const k = i - row * perRow;
    const leftCount = Math.ceil(inRow / 2);
    const gap = egg || inRow % 2 === 0 ? 0.42 : 0;
    // Left side counts in from the far left; right side counts out from the middle.
    // With an odd row and no egg, one object stands in the middle, so the right side starts one place out.
    const a = k < leftCount ? -(gap + (leftCount - 1 - k) * 0.4) : gap + (k - leftCount + (gap ? 0 : 1)) * 0.4;
    const r = 3.1 + row * 1.5;
    out.set(o.id, new Vector3(Math.sin(a) * r, 0, 2.6 - Math.cos(a) * r));
  });
  return out;
}
