// Left of the room: what the owner has put online. Down from there: what everyone has.
// Home turns to it sideways the way it goes down to Mission Control. It is a place to look, not a thing to do:
// publishing is asked for from the thing itself, and nothing here offers it.
import { Icon } from "@egg/blocks";
import { useEffect, useRef, useState } from "react";
import { go } from "../../state.ts";
import { Everyone } from "./Everyone.tsx";
import { SharePanel } from "./Share.tsx";
import { refresh, signIn, signOut, turn, usePublishing, visit, type Published as Site } from "./store.ts";

const PAGE = 8;
const kindIcon = (c: { kind: string; together: boolean }) => (c.together ? "users" : c.kind === "document" ? "file-text" : "layout-dashboard");

function Row({ site }: { site: Site }) {
  const [open, setOpen] = useState(false);
  return (
    <li className="pub-row" data-open={open || undefined}>
      <div className="pub-row-line">
        <button type="button" className="pub-card-name" onClick={() => void visit(site.id, site.title)}>
          <span className="pub-card-icon" data-seen={site.visibility}><Icon name={kindIcon(site)} size={15} filled /></span>
          <span>{site.title}</span>
        </button>
        <span className="pub-card-seen" aria-label={site.visibility === "public" ? "Public" : "Private"} data-tip={site.visibility === "public" ? "Public" : "Private"}><Icon name={site.visibility === "public" ? "globe" : "lock"} size={14} /></span>
        <button type="button" className="egg-icon-button" aria-label="Sharing" aria-expanded={open} onClick={() => setOpen(!open)}><Icon name="settings" size={15} /></button>
      </div>
      {open && <SharePanel source={site.source} title={site.title} />}
    </li>
  );
}

/** One quiet list, a page at a time, with a filter once it is long. It reads the same with five things or five hundred. */
function Mine() {
  const shelf = usePublishing((s) => s.shelf);
  const signingIn = usePublishing((s) => s.signingIn);
  const [q, setQ] = useState("");
  const [page, setPage] = useState(0);
  const mine = shelf?.mine ?? [];
  const words = q.trim().toLowerCase();
  const found = words ? mine.filter((m) => m.title.toLowerCase().includes(words)) : mine;
  const pages = Math.max(1, Math.ceil(found.length / PAGE));
  const at = Math.min(page, pages - 1);
  return (
    <section className="pub-stop pub-mine" aria-labelledby="pub-title">
      <h2 className="home-title pub-title" id="pub-title">Published</h2>
      <div className="pub-bar">
        {!shelf ? null : !shelf.network ? <button type="button" className="egg-button" onClick={() => go({ overlay: "settings" })}><Icon name="cloud" size={15} />Cloud</button>
          : !shelf.account ? <button type="button" className="egg-button" data-tone="accent" disabled={signingIn} onClick={() => void signIn()}>{signingIn ? "Waiting" : "Sign in"}</button>
          : <>
            {mine.length > PAGE && <label className="pub-search pub-filter egg-surface"><Icon name="search" size={15} /><input value={q} onChange={(e) => { setQ(e.target.value); setPage(0); }} placeholder="Search" aria-label="Search what you published" spellCheck={false} /></label>}
            <button type="button" className="pub-who" aria-label="Sign out" data-tip="Sign out" onClick={() => void signOut()}><Icon name="user" size={14} filled />{shelf.account.name}</button>
          </>}
      </div>
      {shelf?.account && (
        <div className="pub-list egg-surface">
          {found.length ? <ul>{found.slice(at * PAGE, at * PAGE + PAGE).map((site) => <Row key={site.id} site={site} />)}</ul> : <span className="pub-none">{words ? "Nothing found" : "Nothing online"}</span>}
          {pages > 1 && (
            <div className="pub-pager">
              <button type="button" className="egg-icon-button" aria-label="Earlier" disabled={at === 0} onClick={() => setPage(at - 1)}><Icon name="chevron-left" size={15} /></button>
              <span className="egg-num">{at + 1} / {pages}</span>
              <button type="button" className="egg-icon-button pub-next" aria-label="Later" disabled={at >= pages - 1} onClick={() => setPage(at + 1)}><Icon name="chevron-left" size={15} /></button>
            </div>
          )}
        </div>
      )}
    </section>
  );
}

export function PublishedLayer() {
  const side = usePublishing((s) => s.side);
  const scroller = useRef<HTMLDivElement>(null);
  const [below, setBelow] = useState(false);

  // A sideways flick over the room turns to Published; one back the other way, or Escape, returns.
  useEffect(() => {
    let quietUntil = 0;
    const onWheel = (e: WheelEvent) => {
      if (e.ctrlKey || Math.abs(e.deltaX) < Math.abs(e.deltaY) * 1.5 || Math.abs(e.deltaX) < 12 || performance.now() < quietUntil) return;
      const target = e.target as Element | null;
      const overRoom = !!target?.matches?.(".egg-room, .egg-room *, .backdrop *, .app, .greeting, .greeting *") && !target.closest(".egg-panel");
      if (!side && e.deltaX < 0 && overRoom) { quietUntil = performance.now() + 700; turn(true); }
      else if (side && e.deltaX > 0 && !!target?.closest?.(".pub-scroll") && !target.closest("input")) { quietUntil = performance.now() + 700; turn(false); }
    };
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape" && side && !document.querySelector(".pub-visit, .sheet-back")) { e.stopPropagation(); turn(false); } };
    addEventListener("wheel", onWheel, { passive: true });
    addEventListener("keydown", onKey, true);
    return () => { removeEventListener("wheel", onWheel); removeEventListener("keydown", onKey, true); };
  }, [side]);

  useEffect(() => {
    const app = document.querySelector<HTMLElement>(".app");
    app?.toggleAttribute("data-side", side);
    if (side) void refresh();
    else setBelow(false);
    return () => { app?.removeAttribute("data-side"); };
  }, [side]);
  useEffect(() => () => turn(false), []);

  return (
    <>
      <div className="pub-frost" aria-hidden />
      {side && (
        <div className="pub-scroll" ref={scroller} onScroll={(e) => setBelow(e.currentTarget.scrollTop > e.currentTarget.clientHeight / 2)}>
          <Mine />
          <Everyone active={below} />
          <button type="button" className="pub-handle pub-back egg-surface" aria-label="Back to the room" data-tip="Room" onClick={() => turn(false)}><Icon name="chevron-left" size={17} /></button>
          <button type="button" className="pub-down egg-surface" aria-label={below ? "Published" : "Everyone"} data-tip={below ? "Published" : "Everyone"}
            onClick={() => scroller.current?.scrollTo({ top: below ? 0 : scroller.current.clientHeight, behavior: "smooth" })}><Icon name={below ? "arrow-up" : "arrow-down"} size={16} /></button>
        </div>
      )}
    </>
  );
}
