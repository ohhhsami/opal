// Left of the room: what the owner has put online. Up from there: what everyone has.
// Home turns to it sideways the way it goes down to Mission Control. It is a place to look, not a thing to do:
// publishing is asked for from the thing itself, and nothing here offers it.
import { setRoomBlur } from "@egg/shell";
import { Icon } from "@egg/blocks";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { go } from "../../state.ts";
import { Everyone } from "./Everyone.tsx";
import { SignInInvite } from "./Account.tsx";
import { kindIcon, pinThing, useIsPinned } from "./pinned.ts";
import { closeWeb, warmShelf, shelfFreshMs, setPlace, share, signOut, usePublishing, visit, type Published as Site } from "./store.ts";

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

function Tile({ site }: { site: Site }) {
  const [broken, setBroken] = useState(false);
  const picture = site.thumb && !broken ? `${site.url}/thumb?v=${site.thumb}` : null;
  const open = site.visibility === "public";
  const here = site.here ?? 0;
  const pinned = useIsPinned(site.id);
  return (
    <li className="pub-tile egg-surface">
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
    const again = setInterval(() => { if (!document.hidden) void warmShelf(0); }, shelfFreshMs);
    return () => clearInterval(again);
  }, [active]);
  return (
    <section className="pub-stop pub-mine" aria-labelledby="pub-title" inert={!active}>
      <h2 className="home-title pub-title" id="pub-title">Published</h2>
      <div className="pub-bar">
        {!shelf ? null : !shelf.network ? <button type="button" className="egg-button" onClick={() => go({ overlay: "settings" })}><Icon name="cloud" size={15} />Cloud</button>
          : !shelf.account ? null
          : <>
            {mine.length > size && <label className="pub-search pub-filter egg-surface"><Icon name="search" size={15} /><input value={q} onChange={(e) => { setQ(e.target.value); setPage(0); }} placeholder="Search" aria-label="Search what you published" spellCheck={false} /></label>}
            <button type="button" className="pub-who" aria-label="Sign out" data-tip="Sign out" onClick={() => void signOut()}><Icon name="user" size={14} filled />{shelf.account.name}</button>
          </>}
      </div>
      <div className="pub-gallery" ref={space} style={{ ["--columns" as string]: fit.columns }}>
        {shelf?.network && !shelf.account && <SignInInvite />}
        {shelf?.account && (found.length
          ? <ul className="pub-tiles" key={`${at}:${words}`}>{found.slice(at * size, at * size + size).map(site => <Tile key={site.id} site={site} />)}</ul>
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
  useEffect(() => { if (enabled) void warmShelf(); }, [enabled]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape" && side && !document.querySelector(".pub-visit, .sheet-back")) { e.stopPropagation(); closeWeb(); } };
    addEventListener("keydown", onKey, true);
    return () => {
      removeEventListener("keydown", onKey, true);
    };
  }, [side]);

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
