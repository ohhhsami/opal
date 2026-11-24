// Per-camera profile (mirroring, hand swap), stored by camera label.
import { DEFAULT_PROFILE } from "./constants.ts";
import type { CameraProfile } from "./types.ts";

const KEY = "egg.hands.profiles";

type Store = Pick<Storage, "getItem" | "setItem">;

function storage(given?: Store): Store | null {
  if (given) return given;
  try {
    return typeof localStorage === "undefined" ? null : localStorage;
  } catch {
    return null;
  }
}

function readAll(store: Store | null): Record<string, CameraProfile> {
  try {
    const raw = store?.getItem(KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : null;
    return parsed && typeof parsed === "object" ? (parsed as Record<string, CameraProfile>) : {};
  } catch {
    return {};
  }
}

/** The stored profile for this camera, or null if it has never been set up. */
export function loadProfile(cameraLabel: string, store?: Store): CameraProfile | null {
  const p = readAll(storage(store))[cameraLabel];
  if (!p) return null;
  return { mirror: p.mirror !== false, swapHands: p.swapHands === true };
}

export function saveProfile(cameraLabel: string, profile: CameraProfile, store?: Store): void {
  const s = storage(store);
  if (!s) return;
  try {
    s.setItem(KEY, JSON.stringify({ ...readAll(s), [cameraLabel]: profile }));
  } catch {
    // Storage is full or blocked. The profile then lasts for this session only.
  }
}

export function defaultProfile(): CameraProfile {
  return { ...DEFAULT_PROFILE };
}
