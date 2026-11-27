// How times and degrees are written: 11:30am and Celsius unless the owner picks otherwise in Settings.
// Kept on this computer, like the weather: it is how this person reads, not part of the egg.
import { useSyncExternalStore } from "react";

export type Formats = { clock: "12" | "24"; degrees: "c" | "f" };

const KEY = "egg.formats";
const DEFAULTS: Formats = { clock: "12", degrees: "c" };
const listeners = new Set<() => void>();
let current: Formats = read();

function read(): Formats {
  try { return { ...DEFAULTS, ...(JSON.parse(globalThis.localStorage?.getItem(KEY) ?? "{}") as Partial<Formats>) }; } catch { return DEFAULTS; }
}

export function setFormats(change: Partial<Formats>): void {
  current = { ...current, ...change };
  try { localStorage.setItem(KEY, JSON.stringify(current)); } catch { /* this session only */ }
  for (const l of listeners) l();
}

export function useFormats(): Formats {
  return useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l); }, () => current);
}

/** 11:30am, or 23:30. */
export function clock(d: Date, f: Formats["clock"]): string {
  const mm = String(d.getMinutes()).padStart(2, "0");
  if (f === "24") return `${String(d.getHours()).padStart(2, "0")}:${mm}`;
  return `${d.getHours() % 12 || 12}:${mm}${d.getHours() < 12 ? "am" : "pm"}`;
}

/** 27°C, or 81°F. Weather is kept in Celsius. */
export const degrees = (celsius: number, f: Formats["degrees"]): string => (f === "f" ? `${Math.round(celsius * 9 / 5 + 32)}°F` : `${Math.round(celsius)}°C`);
