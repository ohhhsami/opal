// Transient narrowing of a view: search and quick filters. Not saved; the saved view is the definition.
import type { Condition } from "@egg/schema";
import { useSyncExternalStore } from "react";

export type ViewState = { search: string; filters: Condition[] };
const EMPTY: ViewState = { search: "", filters: [] };
const states = new Map<string, ViewState>();
const listeners = new Set<() => void>();

export function setViewState(viewId: string, patch: Partial<ViewState>): void {
  states.set(viewId, { ...(states.get(viewId) ?? EMPTY), ...patch });
  for (const l of listeners) l();
}

export function useViewState(viewId: string): ViewState {
  return useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l); }, () => states.get(viewId) ?? EMPTY);
}
