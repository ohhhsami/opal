import { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import type { Moment, RoomObject } from "@egg/shell";
import { useCanvasHeld } from "../stage/canvas-store.ts";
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

export function useBus(workspace: string, objects: RoomObject[], speaking: boolean) {
  const arrivals = useStore(s => s.arrivals);
  const showing = useSyncExternalStore(subscribe, visible);
  const drawing = useCanvasHeld();
  const key = `opal:first-bus:${workspace}`;
  const [waiting, setWaiting] = useState(() => {
    let saved = null;
    try { saved = localStorage.getItem(key); } catch { /* session only */ }
    return waitingForBus(saved, !objects.some(o => o.kind === "hatchling" && !o.orb));
  });
  const [ride, setRide] = useState<Moment[] | null>(null);
  const [ready, setReady] = useState(false);
  const [playing, setPlaying] = useState(false);
  const started = useRef(false);
  const finish = useCallback(() => {
    started.current = false;
    setPlaying(false);
    setWaiting(false);
    setRide(null);
  }, []);
  useLayoutEffect(() => {
    try { localStorage.setItem(key, waiting ? "waiting" : "seen"); } catch { /* session only */ }
  }, [key, waiting]);

  // A hidden tab need not play the ride again when another tab already showed it.
  useEffect(() => {
    if (!waiting || ride) return;
    const seen = (event: StorageEvent) => {
      if (event.key === key && event.newValue === "seen") setWaiting(false);
    };
    window.addEventListener("storage", seen);
    return () => window.removeEventListener("storage", seen);
  }, [waiting, ride, key]);

  useLayoutEffect(() => {
    if (!waiting || started.current || (!ride && (!ready || !showing || speaking || drawing))) return;
    const next = firstRiders(objects, arrivals).filter(rider => !ride?.some(item => item.object === rider.object));
    if (next.length) setRide([...(ride ?? []), ...next]);
  }, [waiting, ride, ready, showing, speaking, drawing, objects, arrivals]);

  const onArrival = (a: Moment, animates: boolean) => {
    if (a.firstBus && !animates) finish();
    if (arrivals.length) setState(s => ({
      arrivals: s.arrivals.filter(item => a.firstBus ? item.object !== a.object : item.key !== a.key),
    }));
  };
  const onFirstBus = useCallback((active: boolean) => {
    if (active) {
      started.current = true;
      setPlaying(true);
    } else if (started.current) finish();
  }, [finish]);
  return {
    presenting: !!ride,
    playing,
    objects: waiting && !ride ? [] : objects,
    arrivals: ride ? [...ride, ...arrivals.filter(item => !ride.some(rider => rider.object === item.object))] : waiting ? [] : arrivals,
    onArrival,
    onFirstBus,
    onFirstBusReady: setReady,
  };
}
