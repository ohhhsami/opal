// In the world the rail steps aside (owner, 2026-12-01): once the cursor has been in the world a while, the rail goes
// off to the left and the window takes its gutter, so the gap on the left is the gap on the right. Touching that gap
// brings the rail back. Only where there is a cursor, and never while a thing is open beside the rail.
import { useCallback, useEffect, useRef, useState } from "react";
import { usePublishing } from "./store.ts";

const AFTER = 1800;

export function useTuck(active: boolean) {
  const visiting = usePublishing((s) => !!s.visit);
  const [tucked, setTucked] = useState(false);
  const world = useRef<HTMLDivElement>(null);
  const can = active && !visiting && typeof matchMedia === "function" && matchMedia("(hover: hover) and (pointer: fine)").matches;

  const show = useCallback(() => setTucked(false), []);

  // Whether the cursor is over the world is read from the frame being hovered, four times a second while the world
  // is in front: a cursor going straight into a frame does not always send this page an event.
  useEffect(() => {
    const el = world.current;
    if (!can || !el) { setTucked(false); return; }
    let since = 0;
    const id = setInterval(() => {
      if (!el.matches(":hover")) { since = 0; return; }
      since ||= performance.now();
      if (performance.now() - since >= AFTER) setTucked(true);
    }, 250);
    return () => clearInterval(id);
  }, [can]);

  // The rail is marked on the app, and comes back if it is reached by the keyboard.
  useEffect(() => {
    const app = document.querySelector<HTMLElement>(".app");
    app?.toggleAttribute("data-tucked", tucked && can);
    const onFocus = (e: FocusEvent) => { if ((e.target as Element | null)?.closest?.(".rail")) show(); };
    addEventListener("focusin", onFocus);
    return () => { app?.removeAttribute("data-tucked"); removeEventListener("focusin", onFocus); };
  }, [tucked, can, show]);

  return { tucked: tucked && can, world, show };
}
