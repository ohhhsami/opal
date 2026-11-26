// How big panels are. The size chosen for records and the side width are remembered on this computer: they are
// how the owner works, not what the app is, so they stay out of the definition. A page made full is for now only.
import { useSyncExternalStore } from "react";

export type RecordSize = "centre" | "side" | "full";
export type Sizes = { record: RecordSize; side: number; page: boolean };

const SIDE = { min: 380, max: 760, start: 480 };
const read = (): Sizes => {
  const record = localStorage.getItem("egg.recordSize");
  return { record: record === "side" || record === "full" ? record : "centre", side: clampSide(Number(localStorage.getItem("egg.sideWidth")) || SIDE.start), page: false };
};
export const clampSide = (w: number) => Math.round(Math.min(SIDE.max, Math.max(SIDE.min, w)));

let sizes = read();
const listeners = new Set<() => void>();

export function setSizes(patch: Partial<Sizes>): void {
  sizes = { ...sizes, ...patch };
  if (patch.record) localStorage.setItem("egg.recordSize", patch.record);
  if (patch.side) localStorage.setItem("egg.sideWidth", String(patch.side));
  for (const l of listeners) l();
}

export const getSizes = (): Sizes => sizes;

export function useSizes(): Sizes {
  return useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l); }, () => sizes);
}
