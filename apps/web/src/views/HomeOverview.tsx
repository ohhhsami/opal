// Home is the room, and this is the little it says: for each module, what wants the user now and the actions
// they take most. A module's own numbers are on its overview page, one pick away.
// The tiles live below the room, under the title Mission Control. Scrolling snaps between the two: the room blurs
// past recognising, and once the scroll has settled the title and the tiles float in one by one. The room keeps the
// pointer, so a scroll over it is passed on here.
import { Icon } from "@egg/blocks";
import { type EggRecord, moduleHome, modulesOf } from "@egg/schema";
import { setRoomBlur, tileColour } from "@egg/shell";
import { useLiveQuery } from "@tanstack/react-db";
import { type CSSProperties, type RefObject, useLayoutEffect, useRef, useState } from "react";
import { talkTo, useStore } from "../state.ts";
import { records } from "../sync.ts";
import { FocusTile } from "./FocusTile.tsx";
import { canScrollWithin } from "./scroll-edge.ts";
import { HelperGrowth } from "./HelperGrowth.tsx";

export function HomeOverview({ scroller, below, hidden }: { scroller: RefObject<HTMLDivElement | null>; below: boolean; hidden: boolean }) {
  const definition = useStore((s) => s.definition);
  const proposals = useStore((s) => s.proposals);
  const { data } = useLiveQuery((q) => q.from({ r: records }));
  const all = (data as EggRecord[] | undefined) ?? [];
  const moduleOf = (hatchling: string) => definition.hatchlings[hatchling]?.module;
  const modules = modulesOf(definition).map((m, i) => ({ ...m, color: tileColour(m.color, i), home: moduleHome(definition, m.id) })).filter((m) => m.home);
  const loose = proposals.filter((p) => !modules.some((m) => m.id === moduleOf(p.hatchling)));
  const helpers = Object.values(definition.hatchlings).filter((h) => h.kind !== "first");
  const tiles = modules.length + (loose.length > 0 ? 1 : 0);
  const tileGrid = useRef<HTMLDivElement>(null);
  const measureTileRows = tiles > 1 && helpers.length > 0;
  useLayoutEffect(() => {
    const grid = tileGrid.current;
    const layout = grid?.parentElement;
    if (!measureTileRows || !grid || !layout) return;
    const resize = new ResizeObserver(([entry]) => {
      layout.style.setProperty("--home-tiles-height", `${entry.borderBoxSize[0].blockSize}px`);
    });
    resize.observe(grid, { box: "border-box" });
    return () => {
      resize.disconnect();
      layout.style.removeProperty("--home-tiles-height");
    };
  }, [measureTileRows]);
  const order = (i: number) => ({ "--i": i }) as CSSProperties;
  return (
    <>
      <div className="home-frost" aria-hidden />
      <div className="home-scroll" ref={scroller} inert={hidden}>
        <div className="home-stop" aria-hidden />
        <section className="home-stop home-overview" data-in={below || undefined} inert={!below} aria-labelledby="home-title">
          <h2 className="home-title" id="home-title">Mission Control</h2>
          <div className="home-layout" data-helpers={helpers.length > 0 || undefined} data-single={tiles === 1 || undefined}>
            {tiles === 0 && helpers.length > 0 && (
              <div className="home-tiles-empty egg-surface">
                <Icon name="layout-dashboard" size={22} />
                <span>No cards yet</span>
              </div>
            )}
            {tiles > 0 && <div ref={tileGrid} className="home-tiles" style={{ "--n": tiles } as CSSProperties}>
              {modules.map((m, i) => <FocusTile key={m.id} m={{ ...m, home: m.home! }} all={all} proposals={proposals.filter((p) => moduleOf(p.hatchling) === m.id)} style={order(i)} />)}
              {loose.length > 0 && (
                <button type="button" className="home-tile egg-surface" style={order(modules.length)} onClick={() => talkTo("h_first")}>
                  <span className="home-tile-name"><Icon name="bell" size={16} /><span>Waiting</span></span>
                  <span className="home-tile-stats"><span><b className="egg-num">{loose.length}</b><small>To approve</small></span></span>
                </button>
              )}
            </div>}
            {helpers.length > 0 && <HelperGrowth helpers={helpers.map((h) => h.id)} />}
          </div>
        </section>
      </div>
    </>
  );
}

// Over the room, the scroll goes to whatever is under the pointer: the room's own canvas. So one flick there goes
// to the stop above or below; over the tiles the scroll is the page's own. `below` turns true once the scroll has
// come to rest on the tiles, and false as soon as it starts back up.
export function useBelowTheRoom(on: boolean) {
  const scroller = useRef<HTMLDivElement>(null);
  const [below, setBelow] = useState(false);
  const pending = useRef(false);
  const show = (down: boolean) => {
    const el = scroller.current;
    if (!el) { pending.current = down; return; }
    el.scrollTo({ top: down ? el.clientHeight : 0, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" });
  };
  useLayoutEffect(() => {
    const el = scroller.current;
    if (!on || !el) return;
    // The room can mount after this effect because its 3D renderer is lazy-loaded. Set the values on
    // the stable app root so the eventual room and the frost layer both receive the current progress.
    const app = el.parentElement;
    let quietUntil = 0;
    const onWheel = (e: WheelEvent) => {
      if (e.ctrlKey || app?.hasAttribute("data-side") || Math.abs(e.deltaY) < Math.abs(e.deltaX) || Math.abs(e.deltaY) < 4) return;
      const target = e.target as Element | null;
      const overview = target?.closest?.(".home-overview");
      if (target && overview && canScrollWithin(target, overview, Math.sign(e.deltaY))) return;
      // Up from the top of the tiles goes back to the room too, so the way back never waits on the browser.
      const tilesTop = !!overview && e.deltaY < 0 && el.scrollTop <= el.clientHeight + 2;
      if (!tilesTop && (!target?.matches?.(".egg-room, .egg-room *, .backdrop *, .app, .greeting, .greeting *") || target.closest(".egg-panel"))) return;
      if (performance.now() < quietUntil) return;
      const down = e.deltaY > 0;
      const atTop = el.scrollTop < el.clientHeight / 2;
      if (down !== atTop) return;
      quietUntil = performance.now() + 700;
      el.scrollTo({ top: down ? el.clientHeight : 0, behavior: "smooth" });
    };
    const settle = () => setBelow(el.scrollTop > el.clientHeight / 2);
    // Once past halfway the room is gone, so the scroll takes the pointer itself and a scroll anywhere moves it.
    const leave = () => {
      const progress = Math.max(0, Math.min(1, el.scrollTop / Math.max(1, el.clientHeight)));
      el.toggleAttribute("data-away", progress > 0.5);
      app?.style.setProperty("--home-blur", `${progress * 80}px`);
      setRoomBlur("home", progress * 80);
      app?.style.setProperty("--home-progress", `${progress}`);
      if (el.scrollTop < el.clientHeight * 0.9) setBelow(false);
    };
    // Home opens on the room unless the rail asked for Mission Control before this surface mounted.
    const down = pending.current;
    pending.current = false;
    el.scrollTop = down ? el.clientHeight : 0;
    setBelow(down);
    leave();
    addEventListener("wheel", onWheel, { passive: true });
    el.addEventListener("scrollend", settle);
    el.addEventListener("scroll", leave, { passive: true });
    return () => {
      removeEventListener("wheel", onWheel);
      el.removeEventListener("scrollend", settle);
      el.removeEventListener("scroll", leave);
      app?.style.removeProperty("--home-blur");
      setRoomBlur("home", 0);
      app?.style.removeProperty("--home-progress");
    };
  }, [on]);
  return { scroller, below, show };
}
