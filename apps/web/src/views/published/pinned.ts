// Published things pinned to the Published rail. They belong to the account, not the egg, so they are kept on this
// computer. A pin keeps the title it had, so the rail shows it before the shelf is in; once the shelf says a thing
// is no longer online, its pin is not shown.
import { useSyncExternalStore } from "react";
import { usePublishing } from "./store.ts";

export type PinnedThing = { id: string; title: string; kind: string; together: boolean };

const KEY = "egg.publishedPins";
const read = (): PinnedThing[] => { try { return JSON.parse(globalThis.localStorage?.getItem(KEY) ?? "[]") as PinnedThing[]; } catch { return []; } };
let pins = read();
const listeners = new Set<() => void>();
const keep = (next: PinnedThing[]): void => {
  pins = next;
  try { localStorage.setItem(KEY, JSON.stringify(pins)); } catch { /* this session only */ }
  listeners.forEach((fn) => fn());
};
const usePins = (): PinnedThing[] => useSyncExternalStore((fn) => { listeners.add(fn); return () => listeners.delete(fn); }, () => pins);

/** A thing's icon, on its tile and in the rail. */
export const kindIcon = (c: { kind: string; together: boolean }) => (c.together ? "users" : c.kind === "document" ? "file-text" : "layout-dashboard");

export const pinThing = (thing: PinnedThing, on: boolean): void => {
  const rest = pins.filter((p) => p.id !== thing.id);
  keep(on ? [...rest, { id: thing.id, title: thing.title, kind: thing.kind, together: thing.together }] : rest);
};

export const useIsPinned = (id: string): boolean => usePins().some((p) => p.id === id);

/** The pins to show, titled as the shelf has them now. */
export function usePinnedThings(): PinnedThing[] {
  const all = usePins();
  const shelf = usePublishing((s) => s.shelf);
  if (!shelf?.account) return all;
  const online = new Map(shelf.mine.map((m) => [m.id, m]));
  return all.flatMap((p) => { const now = online.get(p.id); return now ? [{ ...p, title: now.title }] : []; });
}
