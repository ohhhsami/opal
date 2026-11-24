// The canvas surface: cards as slabs, panned and zoomed by the camera of the stage.
import type { Arrangement } from "@egg/schema";
import { useEffect, useRef } from "react";
import { useStore } from "../state.ts";
import { applyArrangement, dragCard, fitAll, forget, measured, panBy, seePointer, setView, useCanvas, zoomBy } from "./canvas-store.ts";
import { CardView } from "./CardView.tsx";

export function Canvas() {
  const cards = useStore((s) => s.cards);
  const arrangement = useStore((s) => s.arrangement);
  const c = useCanvas();
  const ref = useRef<HTMLDivElement>(null);
  const drag = useRef<{ id: string | null; x: number; y: number } | null>(null);
  const known = useRef(new Set<string>());

  useEffect(() => {
    const el = ref.current!;
    let seen = 0;
    const ro = new ResizeObserver(() => { setView(el.clientWidth, el.clientHeight); if (seen && Math.abs(seen - el.clientWidth) > 120) fitAll(); seen = el.clientWidth; });
    ro.observe(el);
    // Listened for on the window, and matched by position: inside a drawn panel the wheel does not always
    // arrive at this element, and a pinch that is not stopped here zooms the whole browser page instead.
    const wheel = (e: WheelEvent) => {
      const r = el.getBoundingClientRect();
      const inside = e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
      if (!inside || (e.target as Element | null)?.closest?.(".chrome, .sheet-back")) return;
      e.preventDefault();
      if (e.ctrlKey || e.metaKey) zoomBy(Math.exp(-e.deltaY * 0.01), e.clientX - r.left, e.clientY - r.top); else panBy(-e.deltaX, -e.deltaY);
    };
    addEventListener("wheel", wheel, { passive: false, capture: true });
    return () => { ro.disconnect(); removeEventListener("wheel", wheel, { capture: true }); };
  }, []);
  // Cards that left the stage give up their place.
  useEffect(() => { const ids = new Set(cards.map((x) => x.id)); for (const id of known.current) if (!ids.has(id)) { forget(id); known.current.delete(id); } for (const id of ids) known.current.add(id); }, [cards]);
  // A template arranges once every card it covers has been measured.
  const allMeasured = cards.length > 0 && cards.every((x) => c.size[x.id]);
  useEffect(() => { if (arrangement && allMeasured) applyArrangement(arrangement as Arrangement); }, [arrangement, allMeasured, cards.length]);
  // Cards that were already there when the stage opened are framed once, so none starts out of sight.
  const framed = useRef(false);
  useEffect(() => { if (allMeasured && !arrangement && !framed.current) { framed.current = true; requestAnimationFrame(fitAll); } }, [allMeasured, arrangement]);

  return (
    <div className="canvas" ref={ref}
      onPointerMove={(e) => {
        const r = ref.current!.getBoundingClientRect();
        seePointer(e.clientX - r.left, e.clientY - r.top);
        const d = drag.current;
        if (!d) return;
        if (d.id) dragCard(d.id, e.clientX - d.x, e.clientY - d.y); else panBy(e.clientX - d.x, e.clientY - d.y);
        drag.current = { ...d, x: e.clientX, y: e.clientY };
      }}
      onPointerDown={(e) => {
        const t = e.target as HTMLElement;
        const head = t.closest("[data-drag]");
        if (t.closest("button, input, a, [contenteditable]") || (!head && t.closest(".card"))) return;
        drag.current = { id: head ? head.closest<HTMLElement>("[data-card]")!.dataset.card! : null, x: e.clientX, y: e.clientY };
        (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      }}
      onPointerUp={() => { drag.current = null; }}>
      <div className="canvas-plane" style={{ transform: `translate(${c.pan.x}px, ${c.pan.y}px) scale(${c.zoom})` }}>
        <svg className="canvas-links" aria-hidden>
          {c.links.map((l) => {
            const a = c.pos[l.from], b = c.pos[l.to], sa = c.size[l.from], sb = c.size[l.to];
            if (!a || !b || !sa || !sb) return null;
            const x1 = a.x + sa.w / 2, y1 = a.y + sa.h / 2, x2 = b.x + sb.w / 2, y2 = b.y + sb.h / 2;
            return <g key={`${l.from}-${l.to}`}><line x1={x1} y1={y1} x2={x2} y2={y2} />{l.label && <text x={(x1 + x2) / 2} y={(y1 + y2) / 2 - 6}>{l.label}</text>}</g>;
          })}
        </svg>
        {cards.map((card) => {
          const p = c.pos[card.id];
          return (
            <div key={card.id} data-card={card.id} className="canvas-card" style={{ transform: `translate(${p?.x ?? 0}px, ${p?.y ?? 0}px)`, visibility: p ? "visible" : "hidden" }}>
              <CardView card={card} onMeasure={(w, h) => measured(card.id, w, h, { nextTo: card.nextTo, side: card.side })} />
            </div>
          );
        })}
      </div>
    </div>
  );
}
