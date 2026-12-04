// Left of the room: what the owner has put online. Up from there: what everyone has.
// Home turns to it sideways the way it goes down to Mission Control. It is a place to look, not a thing to do:
// publishing is asked for from the thing itself, and nothing here offers it.
import { setRoomBlur } from "@egg/shell";
import { Icon } from "@egg/blocks";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { go } from "../../state.ts";
import { Everyone } from "./Everyone.tsx";
import { SignIn } from "./Account.tsx";
import { kindIcon, pinThing, useIsPinned } from "./pinned.ts";
import { closeWeb, openWeb, refresh, setPlace, share, signOut, usePublishing, visit, type Published as Site } from "./store.ts";

/** A tile is a picture, 16 to 10, over one line: its name, who is here, who can see it, its pin, its sharing. */
const TILE = { min: 232, gap: 18, foot: 46, pad: 16, most: 4 } as const;

/** How many tiles the space holds in whole rows, so the gallery is a page and never a scroll. */
function useFit() {
  const ref = useRef<HTMLDivElement>(null);
  const [fit, setFit] = useState({ columns: 4, rows: 2 });
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => {
      const columns = Math.max(1, Math.min(TILE.most, Math.floor((el.clientWidth + TILE.gap) / (TILE.min + TILE.gap))));
      const width = (el.clientWidth - (columns - 1) * TILE.gap) / columns;
      const rows = Math.max(1, Math.floor((el.clientHeight + TILE.gap) / ((width - TILE.pad) * 0.625 + TILE.pad + TILE.foot + TILE.gap)));
      setFit((was) => (was.columns === columns && was.rows === rows ? was : { columns, rows }));
    };
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(el);
    return () => watch.disconnect();
  }, []);
  return [ref, fit] as const;
}

function Tile({ site, i }: { site: Site; i: number }) {
  const [broken, setBroken] = useState(false);
  const picture = site.thumb && !broken ? `${site.url}/thumb?v=${site.thumb}` : null;
  const open = site.visibility === "public";
  const here = site.here ?? 0;
  const pinned = useIsPinned(site.id);
  return (
    <li className="pub-tile egg-surface" style={{ ["--i" as string]: i }}>
      <button type="button" className="pub-tile-open" aria-label={site.title} onClick={() => void visit(site.id, site.title)}>
        {picture ? <img src={picture} alt="" loading="lazy" draggable={false} onError={() => setBroken(true)} /> : <span className="pub-tile-blank" data-seen={site.visibility}><Icon name={kindIcon(site)} size={30} filled /></span>}
      </button>
      <div className="pub-tile-foot">
        <span className="pub-tile-name">{site.title}</span>
        <span className="pub-tile-here egg-num" data-live={here > 0 || undefined} aria-label={`${here} here now`} data-tip={`${here} here now`}><Icon name="users" size={13} filled={here > 0} />{here}</span>
        <span className="pub-tile-seen" data-seen={site.visibility} aria-label={open ? "Public" : "Private"} data-tip={open ? "Public" : "Private"}><Icon name={open ? "globe" : "lock"} size={14} /></span>
        <button type="button" className="egg-icon-button pub-tile-pin" aria-label={pinned ? "Unpin" : "Pin"} aria-pressed={pinned} onClick={() => pinThing(site, !pinned)}><Icon name="pin" size={15} filled={pinned} /></button>
        <button type="button" className="egg-icon-button" aria-label="Sharing" onClick={() => share({ source: site.source, title: site.title })}><Icon name="settings" size={15} /></button>
      </div>
    </li>
  );
}

/** A gallery of what is online, a page at a time, with a filter once it is more than a page. It reads the same with five things or five hundred. */
function Mine({ active }: { active: boolean }) {
  const shelf = usePublishing((s) => s.shelf);
  const [q, setQ] = useState("");
  const [page, setPage] = useState(0);
  const [space, fit] = useFit();
  const size = fit.columns * fit.rows;
  const mine = shelf?.mine ?? [];
  const words = q.trim().toLowerCase();
  const found = words ? mine.filter((m) => m.title.toLowerCase().includes(words)) : mine;
  const pages = Math.max(1, Math.ceil(found.length / size));
  const at = Math.min(page, pages - 1);
  // Who is here changes while the owner looks: the gallery asks again, only while it is in front.
  useEffect(() => {
    if (!active) return;
    const again = setInterval(() => { if (!document.hidden) void refresh(); }, 20_000);
    return () => clearInterval(again);
  }, [active]);
  return (
    <section className="pub-stop pub-mine" aria-labelledby="pub-title" inert={!active}>
      <h2 className="home-title pub-title" id="pub-title">Published</h2>
      <div className="pub-bar">
        {!shelf ? null : !shelf.network ? <button type="button" className="egg-button" onClick={() => go({ overlay: "settings" })}><Icon name="cloud" size={15} />Cloud</button>
          : !shelf.account ? <SignIn />
          : <>
            {mine.length > size && <label className="pub-search pub-filter egg-surface"><Icon name="search" size={15} /><input value={q} onChange={(e) => { setQ(e.target.value); setPage(0); }} placeholder="Search" aria-label="Search what you published" spellCheck={false} /></label>}
            <button type="button" className="pub-who" aria-label="Sign out" data-tip="Sign out" onClick={() => void signOut()}><Icon name="user" size={14} filled />{shelf.account.name}</button>
          </>}
      </div>
      <div className="pub-gallery" ref={space} style={{ ["--columns" as string]: fit.columns }}>
        {shelf?.account && (found.length
          ? <ul className="pub-tiles" key={`${at}:${words}`}>{found.slice(at * size, at * size + size).map((site, i) => <Tile key={site.id} site={site} i={i} />)}</ul>
          : <span className="pub-none">{words ? "Nothing found" : "Nothing online"}</span>)}
      </div>
      <div className="pub-pager" data-off={pages < 2 || undefined}>
        <button type="button" className="egg-icon-button" aria-label="Earlier" disabled={at === 0} onClick={() => setPage(at - 1)}><Icon name="chevron-left" size={15} /></button>
        <span className="egg-num">{at + 1} / {pages}</span>
        <button type="button" className="egg-icon-button pub-next" aria-label="Later" disabled={at >= pages - 1} onClick={() => setPage(at + 1)}><Icon name="chevron-left" size={15} /></button>
      </div>
    </section>
  );
}

function PublishedStops() {
  const above = usePublishing((s) => s.place === "everyone");
  const visiting = usePublishing((s) => !!s.visit);
  const scroller = useRef<HTMLDivElement>(null);
  const startsInWorld = useRef(above);
  useLayoutEffect(() => {
    const el = scroller.current;
    if (el && !startsInWorld.current) el.scrollTop = el.clientHeight;
  }, []);
  return (
    <div className="pub-scroll" ref={scroller} onScroll={(e) => setPlace(e.currentTarget.scrollTop < e.currentTarget.clientHeight / 2 ? "everyone" : "mine")}>
      <Everyone active={above && !visiting} />
      <Mine active={!above && !visiting} />
    </div>
  );
}

export function PublishedLayer({ enabled }: { enabled: boolean }) {
  const side = usePublishing((s) => s.side);
  const quietUntil = useRef(0);
  // A sideways flick over the room turns left to the web. A flick back over the gallery, or Escape, returns.
  useEffect(() => {
    if (!enabled) return;
    let touch: { x: number; y: number; target: EventTarget | null } | undefined;
    const turnFrom = (target: EventTarget | null, x: number, y: number, threshold: number) => {
      if (Math.abs(x) < Math.abs(y) * 1.5 || Math.abs(x) < threshold || performance.now() < quietUntil.current || !(target instanceof Element)) return;
      if (target.closest("input, textarea, [contenteditable], .egg-panel, .sheet-back, .pub-visit")) return;
      const overRoom = target.closest(".egg-room, .backdrop, .greeting, .home-overview") || target.matches(".app");
      if (!side && x < 0 && overRoom) {
        quietUntil.current = performance.now() + 700;
        void openWeb();
      } else if (side && x > 0 && target.closest(".pub-scroll")) {
        quietUntil.current = performance.now() + 700;
        closeWeb();
      }
    };
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey) turnFrom(e.target, e.deltaX, e.deltaY, 12);
    };
    const onTouchStart = (e: TouchEvent) => {
      const start = e.touches.length === 1 ? e.touches[0] : undefined;
      touch = start && { x: start.clientX, y: start.clientY, target: e.target };
    };
    const onTouchEnd = (e: TouchEvent) => {
      const end = e.changedTouches[0];
      if (touch && end && !e.touches.length) turnFrom(touch.target, end.clientX - touch.x, end.clientY - touch.y, 48);
      touch = undefined;
    };
    const onTouchCancel = () => { touch = undefined; };
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape" && side && !document.querySelector(".pub-visit, .sheet-back")) { e.stopPropagation(); closeWeb(); } };
    addEventListener("wheel", onWheel, { passive: true });
    addEventListener("touchstart", onTouchStart, { passive: true });
    addEventListener("touchend", onTouchEnd, { passive: true });
    addEventListener("touchcancel", onTouchCancel);
    addEventListener("keydown", onKey, true);
    return () => {
      removeEventListener("wheel", onWheel);
      removeEventListener("touchstart", onTouchStart);
      removeEventListener("touchend", onTouchEnd);
      removeEventListener("touchcancel", onTouchCancel);
      removeEventListener("keydown", onKey, true);
    };
  }, [enabled, side]);

  useEffect(() => {
    if (!side) return;
    // The room blurs to 80 px as it turns aside (published.css). Once the blur hides it, it is drawn cheaply.
    const blurred = setTimeout(() => setRoomBlur("side", 80), 250);
    return () => { clearTimeout(blurred); setRoomBlur("side", 0); };
  }, [side]);
  useEffect(() => { if (!enabled) closeWeb(); }, [enabled]);
  useEffect(() => closeWeb, []);

  return (
    <>
      <div className="pub-frost" aria-hidden />
      {enabled && side && <PublishedStops />}
    </>
  );
}
