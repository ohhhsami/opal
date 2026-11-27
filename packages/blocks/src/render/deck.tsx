// Presentation blocks. A deck is a run of pages you scroll through one at a time: each snaps into place and its
// content fades in as it arrives. Presenting fills the screen and hides the notes.
import { createContext, type KeyboardEvent, useContext, useEffect, useRef, useState } from "react";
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
  }, [count]);

  // One flick turns one page, however far the wheel or the trackpad runs on. Pages fit, so nothing inside scrolls.
  const atRef = useRef(0);
  atRef.current = at;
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
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [count]);

  // A record that is a presentation takes the keys as it opens, so the arrows turn its pages at once.
  const fills = !!s.deck?.fill;
  useEffect(() => { if (fills && !document.activeElement?.closest("input, textarea, [contenteditable]")) deck.current?.focus({ preventScroll: true }); }, [fills]);

  useEffect(() => {
    const onChange = () => { if (document.fullscreenElement !== deck.current) setPresenting(false); };
    document.addEventListener("fullscreenchange", onChange);
    return () => document.removeEventListener("fullscreenchange", onChange);
  }, []);

  const go = (i: number) => {
    const page = scroller.current?.querySelector<HTMLElement>(`:scope > [data-page="${Math.min(Math.max(i, 0), count - 1)}"]`);
    page?.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" });
  };

  const present = () => {
    const el = deck.current;
    if (!el) return;
    if (presenting) { setPresenting(false); if (document.fullscreenElement === el) void document.exitFullscreen(); return; }
    setPresenting(true);
    el.focus();
    // A frame may refuse fullscreen. Presenting then stays in place, with the notes hidden.
    el.requestFullscreen?.().then(() => go(at), () => undefined);
  };

  const onKey = (e: KeyboardEvent) => {
    const target = e.target as HTMLElement;
    if (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName)) return;
    const next = ["ArrowDown", "ArrowRight", "PageDown"].includes(e.key) || (e.key === " " && target.tagName !== "BUTTON");
    const back = ["ArrowUp", "ArrowLeft", "PageUp"].includes(e.key);
    if (next || back) { e.preventDefault(); go(at + (next ? 1 : -1)); }
    else if (e.key === "Escape" && presenting && !document.fullscreenElement) present();
  };

  const fill = s.deck?.fill;
  return (
    <div ref={deck} className="egg-deck" tabIndex={0} data-presenting={presenting || undefined} data-fill={fill || undefined}
      style={fill ? undefined : { height: `calc(var(--egg-row) * ${DECK_ROWS})` }} onKeyDown={onKey}>
      <div ref={scroller} className="egg-deck-scroll">
        {cover && <section className="egg-deck-page" data-page={0} data-cover>{cover}</section>}
        {c.children.map((id, i) => <section key={id} className="egg-deck-page" data-page={i + (cover ? 1 : 0)}><PageAt.Provider value={i + 1}>{s.render(id)}</PageAt.Provider></section>)}
      </div>
      <nav className="egg-deck-rail">
        {count <= MAX_DOTS
          ? <span className="egg-deck-dots">{Array.from({ length: count }, (_, i) => <button key={i} type="button" aria-label={String(i + 1)} aria-current={i === at || undefined} onClick={() => go(i)} />)}</span>
          : <span className="egg-ink-3 egg-num egg-deck-count">{at + 1} / {count}</span>}
        <button type="button" className="egg-icon-button egg-deck-present" aria-label="Present" aria-pressed={presenting} onClick={present}><Icon name={presenting ? "minimize-2" : "maximize-2"} size={14} /></button>
      </nav>
    </div>
  );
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
