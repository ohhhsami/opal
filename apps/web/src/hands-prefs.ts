// What this computer remembers about hands: which hand points, whether they were ever turned on, which camera.
import type { Handedness } from "@egg/hands";

export type PrefStore = Pick<Storage, "getItem" | "setItem" | "removeItem">;
const POINT = "egg.hands.point";
const READY = "egg.hands.ready";
const CAMERA = "egg.hands.camera";

function store(given?: PrefStore): PrefStore | null {
  if (given) return given;
  try { return typeof localStorage === "undefined" ? null : localStorage; } catch { return null; }
}
const read = (key: string, s?: PrefStore): string | null => { try { return store(s)?.getItem(key) ?? null; } catch { return null; } };
// A store that is full or blocked: the choice then lasts for this session only.
const write = (key: string, value: string | null, s?: PrefStore): void => {
  try { if (value === null) store(s)?.removeItem(key); else store(s)?.setItem(key, value); } catch { /* See above. */ }
};

/** Which hand points. The other drags. */
export const handsPointHand = (s?: PrefStore): Handedness => (read(POINT, s) === "Left" ? "Left" : "Right");
export const setHandsPointHand = (hand: Handedness, s?: PrefStore): void => write(POINT, hand, s);

/** Hands have come on here before, so the hand button need not show the sheet again. */
export const handsReady = (s?: PrefStore): boolean => read(READY, s) === "1";
export const markHandsReady = (s?: PrefStore): void => write(READY, "1", s);

/** The camera picked in the sheet, if one was. */
export const handsCamera = (s?: PrefStore): string | undefined => read(CAMERA, s) ?? undefined;
export const setHandsCamera = (deviceId: string | null, s?: PrefStore): void => write(CAMERA, deviceId, s);

/** What the hand button does: off when on, the sheet the first time, and after that just on. */
export const handButtonDoes = (running: boolean, s?: PrefStore): "stop" | "start" | "sheet" => (running ? "stop" : handsReady(s) ? "start" : "sheet");
