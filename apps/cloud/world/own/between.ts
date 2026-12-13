// Going between a world someone built and the world everyone shares (plan/36-own-worlds.md). On the way out of a
// built world the place of its dome goes along in the address, and the shared world puts the person down beside it.
import type * as THREE from "three";
import { own } from "../api.ts";
import { getWorld } from "./api.ts";

type Place = { x: number; y: number; z: number };
/** As a world chosen from a list is come to (domes.ts): this far from the dome's middle, this far above its disc, looking down a little and to one side of it. */
const BESIDE = 34, ABOVE = 12, ASIDE = 0.42, DOWN = -0.26;
const AGAIN_MS = 20_000;

/** Where this world's dome stands in the shared world, as last read. Null: it has none (private, or nobody was in it). */
let stands: Place | null = null;
function read(): void {
  if (!own) return;
  void getWorld(own).then((seen) => { stands = seen.stands ?? null; }, () => undefined);
}
// A world gets its dome a moment after its first visitor comes in: asked soon, and now and then after.
if (own) {
  read();
  setTimeout(read, 3000);
  setInterval(read, AGAIN_MS);
}

/** What the address of the next place carries: where this world's dome stands. Nothing when it has none. */
export const backQuery = (): string => (own && stands ? `?x=${Math.round(stands.x)}&y=${Math.round(stands.y)}&z=${Math.round(stands.z)}` : "");

/** The place named in the shared world's address, if one is. */
export function placeAsked(search: string): Place | null {
  const asked = new URLSearchParams(search);
  const n = (key: string): number => (asked.has(key) ? Number(asked.get(key)) : NaN);
  const place = { x: n("x"), y: n("y"), z: n("z") };
  return [place.x, place.y, place.z].every((v) => Number.isFinite(v) && Math.abs(v) <= 1e6) ? place : null;
}

/**
 * In the shared world, with a place in the address: the person starts beside it, a little above, looking at it.
 * True when they were put there, so nothing else chooses where they arrive.
 */
export function arriveBeside(me: { pos: THREE.Vector3; yaw: number; pitch: number; radius: number; limits: { minY: number; maxY: number } }): boolean {
  const place = own ? null : placeAsked(location.search);
  if (!place) return false;
  const invite = /^[1-9]\d{0,8}$/.test(new URLSearchParams(location.search).get("room") ?? "");
  me.pos.set(place.x, Math.min(me.limits.maxY, Math.max(me.limits.minY, place.y + (invite ? 4 : ABOVE))), place.z + (invite ? 12 : BESIDE));
  // Looking along -z, at the dome, and a little to one side of it so it is in view beside the person.
  me.yaw = ASIDE;
  me.pitch = DOWN;
  me.radius = 26;
  return true;
}
