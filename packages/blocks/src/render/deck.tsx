// Presentation blocks. A deck is a run of pages you scroll through one at a time: each snaps into place and its
// content fades in as it arrives. Presenting fills the screen, hides the notes and puts back and next under the page.
import { createContext, type KeyboardEvent, type MouseEvent, useContext, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal, flushSync } from "react-dom";
import { EditText } from "../core/edit-text.tsx";
import { Icon } from "../core/icon.tsx";
import type { BlockProps } from "../core/registry.ts";
import { useSurface } from "../core/runtime.ts";
import { RichText } from "./rich-text.tsx";
import { type Tone, TONES, Visual, type VisualKind, VISUALS } from "./visual.tsx";

/** Which page of its deck a slide is: a slide that names no tone or visual takes the next in turn, so a deck is never one colour. */
const PageAt = createContext(0);
const CYCLE_VISUALS: VisualKind[] = ["mesh", "orbit", "grain", "metaballs", "warp", "swirl", "rays", "smoke"];
export const toneAt = (i: number): Tone => TONES[(i + 3) % TONES.length]!;

const DECK_ROWS = 14;
const MAX_DOTS = 16;
/** How far a wheel must push to turn a page, and how long the rest of a flick is ignored after. */
const FLICK = 24;
const QUIET_MS = 650;

export function Deck({ c }: BlockProps<{ children: string[] }>) {
  const s = useSurface();
  const deck = useRef<HTMLDivElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const [at, setAt] = useState(0);
  const [presenting, setPresenting] = useState(false);
  const cover = s.deck?.cover;
  const count = c.children.length + (cover ? 1 : 0);

  // The page most in view is the current one.
  useEffect(() => {
    const root = scroller.current;
    if (!root) return;
    const io = new IntersectionObserver((entries) => {
      for (const e of entries) if (e.isIntersecting) setAt(Number((e.target as HTMLElement).dataset.page));
    }, { root, threshold: 0.55 });
    for (const page of root.querySelectorAll(":scope > .egg-deck-page")) io.observe(page);
    return () => io.disconnect();
  }, [count, presenting]);

  // One flick turns one page, however far the wheel or the trackpad runs on. Pages fit, so nothing inside scrolls.
  const atRef = useRef(0);
  atRef.current = at;
  /** The page a turn is on its way to, until the scroll settles. */
  const heading = useRef<number | null>(null);
  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    let quietUntil = 0;
    let pushed = 0;
    const onWheel = (e: WheelEvent) => {
      if (e.ctrlKey || Math.abs(e.deltaY) < Math.abs(e.deltaX)) return;
      e.preventDefault();
      const now = performance.now();
      if (now < quietUntil) { quietUntil = now + QUIET_MS / 2; return; }
      pushed += e.deltaY;
      if (Math.abs(pushed) < FLICK) return;
      const by = Math.sign(pushed);
      pushed = 0;
      quietUntil = now + QUIET_MS;
      go(atRef.current + by);
    };
    const settled = () => { heading.current = null; };
    el.addEventListener("wheel", onWheel, { passive: false });
    el.addEventListener("scrollend", settled);
    return () => { el.removeEventListener("wheel", onWheel); el.removeEventListener("scrollend", settled); };
  }, [count, presenting]);

  // A record that is a presentation takes the keys as it opens, so the arrows turn its pages at once.
  const fills = !!s.deck?.fill;
  useEffect(() => { if (fills && !document.activeElement?.closest("input, textarea, [contenteditable]")) deck.current?.focus({ preventScroll: true }); }, [fills]);

  useEffect(() => {
    const onChange = () => { if (document.fullscreenElement !== deck.current) setPresenting(false); };
    document.addEventListener("fullscreenchange", onChange);
    return () => document.removeEventListener("fullscreenchange", onChange);
  }, []);

  const go = (i: number, glide = true) => {
    const to = Math.min(Math.max(i, 0), count - 1);
    const el = scroller.current;
    if (!el) return;
    // Every page is as tall as the scroller, so a page's place is its number.
    if (!glide) { heading.current = null; el.scrollTop = to * el.clientHeight; return; }
    heading.current = to;
    const page = el.querySelector<HTMLElement>(`:scope > [data-page="${to}"]`);
    page?.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" });
  };
  /** One page on from where the deck is heading, so presses in a row each turn a page. */
  const step = (by: number) => go((heading.current ?? atRef.current) + by);

  // Presenting, the deck leaves its panel and is drawn over the whole app, then asks for the screen. Inside a panel
  // of the room a page's moving art is not painted once that page goes full screen (seen in Chrome 158).
  // It comes back to its panel on the page it was showing.
  const composed = useRef(false);
  useLayoutEffect(() => { go(atRef.current, false); }, [presenting]);
  const present = () => {
    if (presenting) { setPresenting(false); if (document.fullscreenElement) void document.exitFullscreen(); return; }
    const here = atRef.current;
    composed.current = !!deck.current?.closest(".egg-composed");
    flushSync(() => setPresenting(true));
    const el = deck.current;
    el?.focus({ preventScroll: true });
    // A frame may refuse fullscreen. Presenting then fills the window.
    el?.requestFullscreen?.().then(() => go(here, false), () => undefined);
  };

  const onKey = (e: KeyboardEvent) => {
    const target = e.target as HTMLElement;
    if (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName)) return;
    const next = ["ArrowDown", "ArrowRight", "PageDown"].includes(e.key) || (e.key === " " && target.tagName !== "BUTTON");
    const back = ["ArrowUp", "ArrowLeft", "PageUp"].includes(e.key);
    if (next || back) { e.preventDefault(); step(next ? 1 : -1); }
    // Escape ends presenting and nothing else: the record or the page under it stays open.
    else if (e.key === "Escape" && presenting) { e.preventDefault(); e.stopPropagation(); present(); }
  };

  // While presenting, a press on the page itself is next. What is pressed to use or to edit keeps its press.
  const onPage = (e: MouseEvent) => {
    if (!presenting || getSelection()?.toString()) return;
    if ((e.target as HTMLElement).closest("a, button, input, textarea, select, label, summary, video, audio, iframe, [contenteditable], [role='button'], [role='textbox']")) return;
    // A press beside a line of text leaves the caret in it. The deck takes the keys back, so the arrows still turn pages.
    deck.current?.focus({ preventScroll: true });
    step(1);
  };

  const fill = s.deck?.fill;
  const place = fill ? undefined : { height: `calc(var(--egg-row) * ${DECK_ROWS})` };
  const body = (
    <div ref={deck} className={presenting ? `egg-deck egg-surface${composed.current ? " egg-composed" : ""}` : "egg-deck"} tabIndex={0}
      data-presenting={presenting || undefined} data-egg-panel={presenting ? "" : undefined} data-egg-above={presenting ? "" : undefined} data-fill={fill || undefined}
      style={presenting ? undefined : place} onKeyDown={onKey}>
      <div ref={scroller} className="egg-deck-scroll" onClick={onPage}>
        {cover && <section className="egg-deck-page" data-page={0} data-cover>{cover}</section>}
        {c.children.map((id, i) => <section key={id} className="egg-deck-page" data-page={i + (cover ? 1 : 0)}><PageAt.Provider value={i + 1}>{s.render(id)}</PageAt.Provider></section>)}
      </div>
      <nav className="egg-deck-rail">
        {count <= MAX_DOTS
          ? <span className="egg-deck-dots">{Array.from({ length: count }, (_, i) => <button key={i} type="button" aria-label={String(i + 1)} aria-current={i === at || undefined} onClick={() => go(i)} />)}</span>
          : <span className="egg-ink-3 egg-num egg-deck-count">{at + 1} / {count}</span>}
        {!presenting && <button type="button" className="egg-deck-present" aria-label="Present" onClick={present}><Icon name="play" size={13} filled /></button>}
      </nav>
      {presenting && (
        <nav className="egg-deck-bar">
          <button type="button" className="egg-deck-turn" aria-label="Back" data-keys="←" aria-disabled={at === 0} onClick={() => step(-1)}><Icon name="chevron-left" size={20} /></button>
          <span className="egg-num egg-deck-at">{at + 1} / {count}</span>
          <button type="button" className="egg-deck-turn" data-next aria-label="Next" data-keys="→" aria-disabled={at >= count - 1} onClick={() => step(1)}><Icon name="chevron-right" size={22} /></button>
          <button type="button" className="egg-deck-turn" data-exit aria-label="Exit" data-keys="Esc" onClick={present}><Icon name="x" size={16} /></button>
        </nav>
      )}
    </div>
  );
  // Its place in the panel is kept while it is away.
  return presenting ? <><div className="egg-deck-away" data-fill={fill || undefined} style={place} />{createPortal(body, document.body)}</> : body;
}

type SlideProps = { title?: string; children: string[]; tone?: Tone; visual?: VisualKind | "none"; icon?: string; image?: string };

export function Slide({ c }: BlockProps<SlideProps>) {
  const s = useSurface();
  const at = useContext(PageAt);
  const isNotes = (id: string) => s.components.get(id)?.component === "SpeakerNotes";
  const tone = c.tone ?? toneAt(at);
  const visual = c.visual === "none" ? null : (c.visual && VISUALS.includes(c.visual) ? c.visual : CYCLE_VISUALS[at % CYCLE_VISUALS.length]!);
  const art = !!(c.image || visual);
  return (
    <section className="egg-slide" data-tone={tone} data-art={art || undefined}>
      <div className="egg-slide-face">
        <div className="egg-slide-words">
          {c.title !== undefined && (
            <div className="egg-slide-title" role="heading" aria-level={2}>
              <EditText value={c.title} disabled={!s.editable} onCommit={(title) => s.patch(c.id, { title }, "Edit")} />
            </div>
          )}
          <div className="egg-slide-body">{c.children.filter((id) => !isNotes(id)).map((id) => s.render(id))}</div>
        </div>
        {art && <Visual kind={visual ?? undefined} tone={tone} icon={c.icon} image={c.image} />}
      </div>
      {c.children.filter(isNotes).map((id) => s.render(id))}
    </section>
  );
}

/** Shown under the slide. A presenting deck hides it. */
export function SpeakerNotes({ c }: BlockProps<{ text: string }>) {
  return <RichText id={c.id} text={c.text} className="egg-notes" />;
}
