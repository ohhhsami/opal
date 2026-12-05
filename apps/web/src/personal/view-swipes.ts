import { useEffect, useEffectEvent, useRef } from "react";
import { flushSync } from "react-dom";
import { getState } from "../state.ts";
import "./view-swipes.css";
import { places } from "@egg/schema";
import { listenViewSwipes, type WorkspaceStop } from "./stack-gesture.ts";
import { openWeb, closeWeb, usePublishing } from "../views/published/store.ts";
import { destination, openWorkspaceWeb, usePersonal } from "./store.ts";

const order: readonly WorkspaceStop[] = ["home", "mission", ...places];

export function useViewSwipes(current: WorkspaceStop | undefined, showHome: (below: boolean) => void) {
  const published = usePublishing(s => s.side);
  const { pins } = usePersonal();
  const active = useRef<ViewTransition | null>(null);
  const navigate = (next: WorkspaceStop) => {
    active.current?.skipTransition();
    active.current = null;
    const roomStop = next === "home" || next === "mission";
    const open = () => {
      if (roomStop) showHome(next === "mission");
      else destination(next);
    };
    // Home and Mission Control already share a native scroll container.
    if (!current || (roomStop && (current === "home" || current === "mission")) ||
        !document.startViewTransition || matchMedia("(prefers-reduced-motion: reduce)").matches) {
      open();
      return;
    }
    if (next === current) return;
    const nav = getState().nav;
    const transition = document.startViewTransition({
      types: [order.indexOf(next) > order.indexOf(current) ? "workspace-down" : "workspace-up"],
      update: () => {
        if (active.current === transition && getState().nav === nav) flushSync(open);
      },
    });
    active.current = transition;
    void transition.ready.catch(() => undefined);
    void transition.finished.then(() => {
      if (active.current === transition) active.current = null;
    });
  };
  const state = useEffectEvent(() => current
    ? { current, published, stops: order.filter(p => p === "home" || p === "mission" || pins.includes(p)) } : undefined);
  const move = useEffectEvent(navigate);
  const turn = useEffectEvent((opening: boolean) => {
    if (!opening) closeWeb();
    else if (current === "home" || current === "mission") void openWorkspaceWeb();
    else void openWeb("mine");
  });
  useEffect(() => listenViewSwipes(state, move, turn), []);
  return navigate;
}
