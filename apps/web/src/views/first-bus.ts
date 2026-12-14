import { useEffect, useLayoutEffect, useState, useSyncExternalStore } from "react";
import type { Moment, RoomObject } from "@egg/shell";
import { setState, useStore } from "../state.ts";

const subscribe = (changed: () => void) => {
  document.addEventListener("visibilitychange", changed);
  return () => document.removeEventListener("visibilitychange", changed);
};
const visible = () => document.visibilityState === "visible";

// A populated workspace on upgrade has already met its helpers. Remember an empty
// one until the first ride can actually start, even across a reload or reconnect.
export function waitingForBus(saved: string | null, empty: boolean): boolean {
  return saved === "waiting" || (saved === null && empty);
}

export function firstRiders(objects: RoomObject[], arrivals: Moment[]): Moment[] {
  return objects.filter(o => o.kind === "hatchling" && !o.orb).map(o => ({
    kind: "arrival", object: o.id, firstBus: true,
    key: arrivals.find(a => a.object === o.id)?.key ?? `first:${o.id}`,
  }));
}

export function useBus(workspace: string, objects: RoomObject[], clear: boolean) {
  const arrivals = useStore(s => s.arrivals);
  const showing = useSyncExternalStore(subscribe, visible);
  const key = `opal:first-bus:${workspace}`;
  const [waiting, setWaiting] = useState(() => {
    let saved = null;
    try { saved = localStorage.getItem(key); } catch { /* session only */ }
    return waitingForBus(saved, !objects.some(o => o.kind === "hatchling" && !o.orb));
  });
  useLayoutEffect(() => {
    try { localStorage.setItem(key, waiting ? "waiting" : "seen"); } catch { /* session only */ }
  }, [key, waiting]);

  // A hidden tab need not play the ride again when another tab already showed it.
  useEffect(() => {
    if (!waiting) return;
    const seen = (event: StorageEvent) => {
      if (event.key === key && event.newValue === "seen") setWaiting(false);
    };
    window.addEventListener("storage", seen);
    return () => window.removeEventListener("storage", seen);
  }, [waiting, key]);

  // Keep the empty room behind the sheet. No rider should appear on the floor before boarding.
  const hold = waiting && !(clear && showing);
  const onArrival = (a: Moment) => {
    if (a.firstBus) setWaiting(false);
    if (arrivals.length) setState(s => ({ arrivals: s.arrivals.filter(item => item.key !== a.key) }));
  };
  return {
    objects: hold ? [] : objects,
    arrivals: hold ? [] : waiting ? firstRiders(objects, arrivals) : arrivals,
    onArrival,
  };
}
