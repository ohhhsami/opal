// What opens over a page: a drawer from the right, a dialog in the middle, or one block made full. A layer is
// drawn inside the panel it was opened from, so it moves with that panel in the room. Escape and a press on the
// softened page close it, the topmost first.
import { type ReactNode, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Icon } from "./icon.tsx";

export type LayerKind = "drawer" | "dialog" | "full";

const open: symbol[] = [];

/** The panel an element sits in: where its layers are drawn. */
export const panelOf = (el: Element | null): Element => el?.closest("[data-egg-panel]") ?? document.body;

export function Layer({ kind, title, size = "medium", from, onClose, children }: { kind: LayerKind; title?: string; size?: "small" | "medium" | "large"; from: Element | null; onClose: () => void; children: ReactNode }) {
  const [wide, setWide] = useState(false);
  const me = useRef(Symbol(kind));
  const body = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const id = me.current;
    open.push(id);
    const key = (e: KeyboardEvent) => { if (e.key === "Escape" && open.at(-1) === id && !(e.target as HTMLElement).closest?.(".egg-pop-body")) { e.stopPropagation(); e.preventDefault(); onClose(); } };
    document.addEventListener("keydown", key, true);
    // A dialog holding a form is done when the form has added its record.
    const done = () => { if (kind === "dialog") onClose(); };
    const el = body.current;
    el?.addEventListener("egg:added", done);
    const back = document.activeElement as HTMLElement | null;
    body.current?.querySelector<HTMLElement>("button, input, textarea, [tabindex]")?.focus({ preventScroll: true });
    return () => { el?.removeEventListener("egg:added", done); document.removeEventListener("keydown", key, true); open.splice(open.indexOf(id), 1); back?.focus?.({ preventScroll: true }); };
  }, []);
  const full = kind === "full" || wide;
  return createPortal(
    <div className="egg-over" data-kind={kind} data-size={size} data-full={full || undefined} onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="egg-over-body" ref={body} role="dialog" aria-modal="true" aria-label={title}>
        <div className="egg-over-head">
          {title && <span className="egg-over-title">{title}</span>}
          <span className="egg-over-end">
            {kind === "drawer" && <button type="button" className="egg-icon-button" aria-label={wide ? "Exit full screen" : "Full screen"} onClick={() => setWide(!wide)}><Icon name={wide ? "full-screen-exit" : "full-screen"} size={14} /></button>}
            <button type="button" className="egg-icon-button" aria-label="Close" data-keys="Esc" onClick={onClose}><Icon name="x" size={15} /></button>
          </span>
        </div>
        <div className="egg-over-content">{children}</div>
      </div>
    </div>,
    panelOf(from),
  );
}
