import { useEffect, useEffectEvent } from "react";
import { places, type PersonalPlace } from "@egg/schema";
import { canScrollWithin } from "../views/scroll-edge.ts";
import { destination, usePersonal } from "./store.ts";

type Stop = PersonalPlace | "mission";
type Step = { current: Stop; stops: Stop[] };
const chrome = ".rail,nav,.side-column,.chrome-talk,.topbar,[role=dialog],[role=alertdialog],[popover]:popover-open,input,textarea,select,[contenteditable=true]";

function surface(target: EventTarget | null) {
  if (!(target instanceof Element) || target.closest(chrome)) return;
  const view = target.closest<HTMLElement>(".pw-surface:not([hidden]),.home-overview[data-in]");
  return view?.closest<HTMLElement>(".home-scroll") ?? view;
}

/** Native scrolling owns the gesture until the nested content is at its edge. */
export function listenViewSwipes(read: () => Step | undefined, move: (place: Stop, direction: number) => void) {
  let previousWheel = -Infinity, distance = 0;
  let wheelOwner: "content" | "pages" | undefined;
  let touch: {x:number; y:number; target:Element; root:HTMLElement; up:boolean; down:boolean} | undefined;
  const step = (direction: number) => {
    const state = read();
    if (!state) return false;
    const index = state.stops.indexOf(state.current);
    const next = index >= 0 && state.stops[index + direction];
    if (!next) return false;
    move(next,direction);
    return true;
  };
  const wheel = (event: WheelEvent) => {
    if (event.ctrlKey || event.shiftKey || Math.abs(event.deltaX) >= Math.abs(event.deltaY)) return;
    const now = performance.now();
    if (now - previousWheel > 190) { wheelOwner = undefined; distance = 0; }
    previousWheel = now;
    if (wheelOwner === "pages") { event.preventDefault(); event.stopPropagation(); return; }
    if (wheelOwner === "content") return;
    const root = surface(event.target);
    if (!root || !read()) { wheelOwner = "content"; return; }
    const direction = Math.sign(event.deltaY);
    if (canScrollWithin(event.target as Element, root, direction)) { wheelOwner = "content"; return; }
    const amount = event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? root.clientHeight : 1);
    distance = Math.sign(distance) === direction ? distance + amount : amount;
    if (Math.abs(distance) < 48 || !step(direction)) return;
    wheelOwner = "pages";
    event.preventDefault();
    event.stopPropagation();
  };
  const start = (event: TouchEvent) => {
    touch = undefined;
    const root = surface(event.target);
    if (!read() || !root || !(event.target instanceof Element) || event.touches.length !== 1 || event.target.closest(".desk-icon,[draggable=true]:not(img)")) return;
    const t = event.touches[0]!;
    touch = {x:t.clientX,y:t.clientY,target:event.target,root,up:!canScrollWithin(event.target,root,-1),down:!canScrollWithin(event.target,root,1)};
  };
  const end = (event: TouchEvent) => {
    const gesture = touch;
    touch = undefined;
    if (!gesture || event.touches.length || event.changedTouches.length !== 1 || !gesture.root.isConnected) return;
    const t = event.changedTouches[0]!, dy = gesture.y - t.clientY, dx = t.clientX - gesture.x;
    if (Math.abs(dy) < 52 || Math.abs(dy) < Math.abs(dx)*1.35 || !(dy > 0 ? gesture.down : gesture.up)) return;
    if (!canScrollWithin(gesture.target,gesture.root,Math.sign(dy))) step(Math.sign(dy));
  };
  const cancel = () => { touch = undefined; };
  window.addEventListener("wheel",wheel,{capture:true,passive:false});
  window.addEventListener("touchstart",start,{capture:true,passive:true});
  window.addEventListener("touchend",end,{capture:true,passive:true});
  window.addEventListener("touchcancel",cancel,true);
  return () => {
    window.removeEventListener("wheel",wheel,true);
    window.removeEventListener("touchstart",start,true);
    window.removeEventListener("touchend",end,true);
    window.removeEventListener("touchcancel",cancel,true);
  };
}

export function useViewSwipes(current: Stop | undefined, showMission: () => void) {
  const { pins } = usePersonal();
  const state = useEffectEvent((): Step | undefined => current && pins.length ? {current,stops:["mission",...places.filter(p => pins.includes(p))]} : undefined);
  const move = useEffectEvent((next: Stop, direction: number) => {
    if (next === "mission") showMission();
    else destination(next);
    if (!matchMedia("(prefers-reduced-motion: reduce)").matches) requestAnimationFrame(() => {
      document.querySelector(next === "mission" ? ".home-overview" : ".pw-surface:not([hidden])")
        ?.animate([{transform:`translateY(${direction*36}px)`,opacity:0.65},{transform:"translateY(0)",opacity:1}],{duration:220,easing:"ease-out"});
    });
  });
  useEffect(() => listenViewSwipes(state,move),[]);
}
