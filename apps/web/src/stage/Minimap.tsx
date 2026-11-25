// The small map at the lower right of the canvas: everything on it, and the part in view. A press on it moves
// the view there. Its button lists the sections; choosing one brings the view to it.
import { useEffect, useRef, useState } from "react";
import { useStore } from "../state.ts";
import { centreOn, goTo, useCanvas } from "./canvas-store.ts";
import { INK_VAR } from "./ink-colours.ts";
import { fitMap, fromMap, type MapFit, seen, union } from "./minimap.ts";
import { inkBounds, strokePath } from "./whiteboard.ts";

const W = 184, H = 120;
/** The colours sections take in turn, as on the canvas. */
const HUES = ["var(--egg-accent)", "var(--egg-tone-violet)", "var(--egg-tone-green)", "var(--egg-tone-amber)", "var(--egg-tone-blue)"];
const tint = (colour: keyof typeof INK_VAR) => (colour === "ink" ? "var(--egg-accent)" : INK_VAR[colour]);

export function Minimap({ view }: { view: { w: number; h: number } }) {
  const c = useCanvas();
  const things = useStore((s) => s.items);
  const ink = useStore((s) => s.ink);
  const [open, setOpen] = useState(false);
  /** While the hand is on the map its scale is kept, so the map does not slide under the hand. */
  const [held, setHeld] = useState<MapFit | null>(null);
  const nav = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => { if (!nav.current?.contains(e.target as Node)) setOpen(false); };
    addEventListener("pointerdown", away, true);
    return () => removeEventListener("pointerdown", away, true);
  }, [open]);

  const cards = Object.entries(c.pos).filter(([id]) => c.size[id]).map(([id, p]) => ({ id, ...p, ...c.size[id]! }));
  const all = union([...cards, ...c.sections, ...things, inkBounds(ink)]);
  if (!all) return null;
  const now = seen(c.pan, c.zoom, view);
  const f = held ?? fitMap(union([all, now])!, W, H);
  const sections = [
    ...c.sections.map((s, i) => ({ key: s.key, name: s.topic, tone: HUES[i % 5]!, rect: { x: s.x, y: s.y, w: s.w, h: s.h } })).filter((s) => s.name),
    // An owner's section has its title on a tab above it.
    ...things.filter((i) => i.kind === "section").map((i) => ({ key: i.id, name: i.text?.trim() || "Section", tone: tint(i.colour), rect: { x: i.x, y: i.y - 48, w: i.w, h: i.h + 48 } })),
  ];
  const to = (e: React.PointerEvent, fit: MapFit) => { const r = e.currentTarget.getBoundingClientRect(); const at = fromMap(fit, e.clientX - r.left, e.clientY - r.top); centreOn(at.x, at.y); };

  return (
    <div className="board-nav" ref={nav} onPointerDown={(e) => e.stopPropagation()} onDoubleClick={(e) => e.stopPropagation()}>
      {open && (
        <div className="board-sections" role="menu" aria-label="Sections">
          {sections.map((s) => (
            <button type="button" role="menuitem" key={s.key} className="board-section-row" style={{ "--tone": s.tone } as React.CSSProperties} onClick={() => { goTo(s.rect); setOpen(false); }}>{s.name}</button>
          ))}
        </div>
      )}
      {sections.length > 0 && (
        <button type="button" className="ctl board-nav-button" aria-label="Sections" data-tip="Sections" aria-expanded={open} onClick={() => setOpen(!open)}>
          <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden><circle cx="2.5" cy="4" r="1.2" /><circle cx="2.5" cy="8" r="1.2" /><circle cx="2.5" cy="12" r="1.2" /><path d="M6 4h8M6 8h8M6 12h8" /></svg>
        </button>
      )}
      <svg className="board-map" width={W} height={H} role="img" aria-label="Map" data-held={held ? "" : undefined}
        onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); setHeld(f); to(e, f); }}
        onPointerMove={(e) => { if (held) to(e, held); }}
        onPointerUp={() => setHeld(null)} onPointerCancel={() => setHeld(null)}>
        <g transform={`scale(${f.k}) translate(${-f.x} ${-f.y})`}>
          {sections.map((s) => <rect key={s.key} className="map-section" x={s.rect.x} y={s.rect.y} width={s.rect.w} height={s.rect.h} rx={30} style={{ "--tone": s.tone } as React.CSSProperties} />)}
          {cards.map((x) => <rect key={x.id} className="map-card" x={x.x} y={x.y} width={x.w} height={x.h} rx={18} />)}
          {things.filter((i) => i.kind !== "section").map((i) => <rect key={i.id} className="map-thing" x={i.x} y={i.y} width={i.w} height={i.h} rx={10} style={{ "--tone": tint(i.colour) } as React.CSSProperties} />)}
          {ink.map((k) => <path key={k.id} className="map-ink" d={strokePath(k)} stroke={INK_VAR[k.colour]} />)}
          <rect className="map-view" x={now.x} y={now.y} width={now.w} height={now.h} rx={6 / f.k} />
        </g>
      </svg>
    </div>
  );
}
