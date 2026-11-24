// Presentation blocks. A deck shows one slide at a time; presenting fills the screen and hides the notes.
import { type KeyboardEvent, useEffect, useRef, useState } from "react";
import { EditText } from "../core/edit-text.tsx";
import { Icon } from "../core/icon.tsx";
import type { BlockProps } from "../core/registry.ts";
import { useSurface } from "../core/runtime.ts";
import { RichText } from "./rich-text.tsx";

const DECK_ROWS = 14;
const MAX_DOTS = 12;
/** Room the padding and the pager take from a full screen, in pixels. */
const CHROME = { x: 32, y: 78 };

export function Deck({ c }: BlockProps<{ children: string[] }>) {
  const s = useSurface();
  const deck = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const [at, setAt] = useState(0);
  const [presenting, setPresenting] = useState(false);
  // The slide keeps the size it has in the panel and is magnified to fill the screen, so it looks the same.
  const [fit, setFit] = useState<{ width: number; height: number; zoom: number } | null>(null);
  const count = c.children.length;
  const index = Math.min(at, Math.max(0, count - 1));
  const go = (by: number) => setAt(Math.min(Math.max(index + by, 0), Math.max(0, count - 1)));

  useEffect(() => {
    // Leaving fullscreen (Escape, or the system's own control) ends presenting.
    const onChange = () => { if (document.fullscreenElement !== deck.current) { setPresenting(false); setFit(null); } };
    document.addEventListener("fullscreenchange", onChange);
    return () => document.removeEventListener("fullscreenchange", onChange);
  }, []);

  const present = () => {
    const el = deck.current;
    if (!el) return;
    if (presenting) {
      setPresenting(false);
      setFit(null);
      if (document.fullscreenElement === el) void document.exitFullscreen();
      return;
    }
    const box = stage.current?.getBoundingClientRect();
    setPresenting(true);
    el.focus();
    // A frame may refuse fullscreen, or never answer. Presenting then stays in place, with the notes hidden.
    el.requestFullscreen?.().then(() => {
      if (document.fullscreenElement !== el || !box?.width || !box.height) return;
      setFit({ width: box.width, height: box.height, zoom: Math.max(1, Math.min((el.clientWidth - CHROME.x) / box.width, (el.clientHeight - CHROME.y) / box.height)) });
    }, () => undefined);
  };

  const onKey = (e: KeyboardEvent) => {
    const target = e.target as HTMLElement;
    if (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName)) return;
    if (e.key === "ArrowRight" || (presenting && (e.key === "PageDown" || (e.key === " " && target.tagName !== "BUTTON")))) { e.preventDefault(); go(1); }
    else if (e.key === "ArrowLeft" || (presenting && e.key === "PageUp")) { e.preventDefault(); go(-1); }
    else if (e.key === "Escape" && presenting && !document.fullscreenElement) present();
  };

  const current = c.children[index];
  return (
    <div ref={deck} className="egg-deck" tabIndex={0} data-presenting={presenting || undefined} style={{ height: `calc(var(--egg-row) * ${DECK_ROWS})` }} onKeyDown={onKey}>
      <div ref={stage} className="egg-deck-stage" style={fit ? { flex: "none", width: fit.width, height: fit.height, zoom: fit.zoom } : undefined}>
        {current !== undefined && s.render(current)}
      </div>
      <div className="egg-deck-pager">
        <button type="button" className="egg-icon-button" aria-label="Previous" aria-disabled={index === 0} onClick={() => go(-1)}><Icon name="chevron-left" size={14} /></button>
        {count <= MAX_DOTS
          ? <span className="egg-deck-dots">{c.children.map((id, i) => <button key={id} type="button" aria-label={String(i + 1)} aria-current={i === index || undefined} onClick={() => setAt(i)} />)}</span>
          : <span className="egg-ink-3 egg-num egg-deck-count">{index + 1} / {count}</span>}
        <button type="button" className="egg-icon-button" aria-label="Next" aria-disabled={index >= count - 1} onClick={() => go(1)}><Icon name="chevron-right" size={14} /></button>
        <button type="button" className="egg-icon-button egg-deck-present" aria-label="Present" aria-pressed={presenting} onClick={present}><Icon name={presenting ? "minimize-2" : "maximize-2"} size={14} /></button>
      </div>
    </div>
  );
}

export function Slide({ c }: BlockProps<{ title?: string; children: string[] }>) {
  const s = useSurface();
  const isNotes = (id: string) => s.components.get(id)?.component === "SpeakerNotes";
  return (
    <section className="egg-slide">
      <div className="egg-slide-face">
        {c.title !== undefined && (
          <div className="egg-slide-title" role="heading" aria-level={2}>
            <EditText value={c.title} disabled={!s.editable} onCommit={(title) => s.patch(c.id, { title }, "Edit")} />
          </div>
        )}
        <div className="egg-slide-body">{c.children.filter((id) => !isNotes(id)).map((id) => s.render(id))}</div>
      </div>
      {c.children.filter(isNotes).map((id) => s.render(id))}
    </section>
  );
}

/** Shown under the slide. A presenting deck hides it. */
export function SpeakerNotes({ c }: BlockProps<{ text: string }>) {
  return <RichText id={c.id} text={c.text} className="egg-notes" />;
}
