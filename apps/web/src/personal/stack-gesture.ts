import type { PersonalPlace } from "@egg/schema";
import { canScrollWithin } from "../views/scroll-edge.ts";

export type WorkspaceStop = "home" | "mission" | PersonalPlace;
type Step = { current: WorkspaceStop; stops: WorkspaceStop[]; published?: boolean };
type Axis = "x" | "y";

function surface(target: EventTarget | null) {
  if (!(target instanceof Element) || target.closest(".rail,.chrome,.side-column,.sheet-back,.egg-panel,.pub-visit,.toasts,[role=dialog],[role=alertdialog],[popover]:popover-open,input,textarea,select,[contenteditable=true]")) return;
  return target.closest<HTMLElement>(".pw-surface:not([hidden]),.home-scroll,.pub-scroll,.app");
}

function axisOf(x: number, y: number): Axis | undefined {
  if (Math.abs(x) > Math.abs(y) * 1.35) return "x";
  if (Math.abs(y) > Math.abs(x) * 1.35) return "y";
}

/** A pan belongs to its starting pane until the next gesture, even if it reaches the edge. */
export function listenViewSwipes(read: () => Step | undefined, move: (place: WorkspaceStop) => void, turn: (published: boolean) => void) {
  function step(axis: Axis, direction: number) {
    const state = read();
    if (!state) return false;
    if (axis === "x") {
      const opening = direction < 0;
      if (opening === !!state.published) return false;
      turn(opening);
      return true;
    }
    if (state.published) return false;
    const index = state.stops.indexOf(state.current);
    const next = index >= 0 && state.stops[index + direction];
    if (!next) return false;
    move(next);
    return true;
  }

  let previousWheel = -Infinity, distance = 0;
  let wheelAxis: Axis | undefined;
  let owner: "content" | "pages" | undefined;
  const wheel = (event: WheelEvent) => {
    if (event.ctrlKey || event.shiftKey) return;
    const now = performance.now();
    if (now - previousWheel > 190) { owner = undefined; wheelAxis = undefined; distance = 0; }
    previousWheel = now;
    if (owner === "pages") { event.preventDefault(); return; }
    if (owner === "content") return;
    const root = surface(event.target);
    if (!root || !read()) { owner = "content"; return; }
    wheelAxis ??= axisOf(event.deltaX, event.deltaY);
    if (!wheelAxis) return;
    const delta = wheelAxis === "x" ? event.deltaX : event.deltaY;
    if (!delta) return;
    const direction = Math.sign(delta);
    if (canScrollWithin(event.target as Element, root, direction, wheelAxis)) { owner = "content"; return; }
    const extent = wheelAxis === "x" ? root.clientWidth : root.clientHeight;
    const amount = delta * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? extent : 1);
    distance = Math.sign(distance) === direction ? distance + amount : amount;
    if (Math.abs(distance) >= 48 && step(wheelAxis, direction)) {
      owner = "pages";
      event.preventDefault();
      event.stopPropagation();
    }
  };

  let touch: { x: number; y: number; target: Element; root: HTMLElement; edges: Set<string> } | undefined;
  const start = (event: TouchEvent) => {
    touch = undefined;
    const target = event.target;
    const root = surface(target);
    if (!read() || !root || !(target instanceof Element) || event.touches.length !== 1 || target.closest(".desk-icon,[draggable=true]:not(img)")) return;
    const edges = new Set<string>();
    for (const axis of ["x","y"] as const) for (const direction of [-1,1]) {
      if (!canScrollWithin(target,root,direction,axis)) edges.add(axis + direction);
    }
    const point = event.touches[0]!;
    touch = { x: point.clientX, y: point.clientY, target, root, edges };
  };
  const end = (event: TouchEvent) => {
    const gesture = touch;
    touch = undefined;
    if (!gesture || event.touches.length || event.changedTouches.length !== 1 || !gesture.root.isConnected) return;
    const point = event.changedTouches[0]!;
    const dx = point.clientX - gesture.x, dy = point.clientY - gesture.y;
    const axis = axisOf(dx, dy);
    if (!axis) return;
    const delta = axis === "x" ? dx : dy;
    const scrollDirection = -Math.sign(delta);
    if (Math.abs(delta) < 52 || !gesture.edges.has(axis + scrollDirection) || canScrollWithin(gesture.target,gesture.root,scrollDirection,axis)) return;
    step(axis, axis === "x" ? Math.sign(dx) : scrollDirection);
  };
  const cancel = () => { touch = undefined; };
  window.addEventListener("wheel", wheel, {capture:true, passive:false});
  window.addEventListener("touchstart", start, {capture:true, passive:true});
  window.addEventListener("touchend", end, {capture:true, passive:true});
  window.addEventListener("touchcancel", cancel, true);
  return () => {
    window.removeEventListener("wheel",wheel,true);
    window.removeEventListener("touchstart",start,true);
    window.removeEventListener("touchend",end,true);
    window.removeEventListener("touchcancel",cancel,true);
  };
}
