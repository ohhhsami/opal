// The canvas surface: cards in sections by topic, panned and zoomed by the camera of the stage. Cards that are
// still being written hold their place as shimmering placeholders. The owner can draw on it, erase, and put
// notes down, with the tools at its edge.
import type { Arrangement } from "@egg/schema";
import { resolveTopics } from "@egg/voice";
import { useEffect, useMemo, useRef } from "react";
import { useStore } from "../state.ts";
import { applyArrangement, describe, dragCard, dropCard, forget, hold, measured, panBy, setInkBox, settle, setView, toCanvas, useCanvas, zoomBy } from "./canvas-store.ts";
import { CardView, PendingCardView } from "./CardView.tsx";
import { INK_VAR, Toolbar } from "./Toolbar.tsx";
import { addNote, arrowPath, draws, eraseStrokes, inkBounds, keepPlace, keepStroke, pathOf, strokePath, strokesNear, useBoard, WIDTH } from "./whiteboard.ts";
import "./canvas.css";

export function Canvas() {
  const cards = useStore((s) => s.cards);
  const pending = useStore((s) => s.pending);
  const adopted = useStore((s) => s.adopted);
  const arrangement = useStore((s) => s.arrangement);
  const ink = useStore((s) => s.ink);
  const board = useBoard();
  const c = useCanvas();
  /** The line being drawn, in canvas coordinates. Drawn straight into its path, not through React, so it keeps up with the hand. */
  const line = useRef<number[] | null>(null);
  const live = useRef<SVGPathElement>(null);
  const erasing = useRef(false);
  /** Space held down: any tool pans while it is, as on any whiteboard. */
  const space = useRef(false);
  useEffect(() => {
    const typing = (t: EventTarget | null) => !!(t as HTMLElement | null)?.closest?.("input, textarea, select, [contenteditable]");
    const down = (e: KeyboardEvent) => { if (e.code === "Space" && !typing(e.target)) { e.preventDefault(); space.current = true; ref.current?.setAttribute("data-panning", ""); } };
    const up = (e: KeyboardEvent) => { if (e.code === "Space") { space.current = false; ref.current?.removeAttribute("data-panning"); } };
    addEventListener("keydown", down);
    addEventListener("keyup", up);
    return () => { removeEventListener("keydown", down); removeEventListener("keyup", up); };
  }, []);
  const liveD = (p: number[]) => (board.tool === "arrow" ? arrowPath(p, WIDTH.arrow) : pathOf(p));
  const ref = useRef<HTMLDivElement>(null);
  const drag = useRef<{ id: string | null; x: number; y: number; moved?: boolean } | null>(null);
  const known = useRef(new Set<string>());

  useEffect(() => {
    const el = ref.current!;
    let seen = 0;
    const ro = new ResizeObserver(() => { setView(el.clientWidth, el.clientHeight); if (seen && Math.abs(seen - el.clientWidth) > 120) settle(); seen = el.clientWidth; });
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
  // What is on the canvas, in order: the cards, then the ones still being written. Each has a topic, its own or
  // the one it follows on from, and the canvas lays them out in sections by it.
  const items = useMemo(() => [...cards.map((x) => ({ id: x.id, topic: x.topic, nextTo: x.nextTo, at: x.at })), ...pending.map((p) => ({ id: p.id, topic: p.topic, at: undefined }))], [cards, pending]);
  useEffect(() => { const topics = resolveTopics(items); describe(items.map((x, order) => ({ id: x.id, topic: topics[x.id] ?? null, order, at: x.at }))); }, [items]);
  useEffect(() => { setInkBox(inkBounds(ink)); }, [ink]);
  const eraseAt = (x: number, y: number) => { const at = toCanvas(x, y); eraseStrokes(strokesNear(ink, at.x, at.y, 10 / c.zoom)); };
  // Cards and placeholders that left the stage give up their place.
  useEffect(() => { const ids = new Set(items.map((x) => x.id)); for (const id of known.current) if (!ids.has(id)) { forget(id); known.current.delete(id); } for (const id of ids) known.current.add(id); }, [items]);
  // A card arrives at its place at once. Only later moves glide.
  const settled = useRef(new Set<string>());
  useEffect(() => { for (const id of Object.keys(c.pos)) settled.current.add(id); });
  // A template arranges once every card it covers has been measured.
  const allMeasured = cards.length > 0 && cards.every((x) => c.size[x.id]);
  useEffect(() => { if (arrangement && allMeasured) applyArrangement(arrangement as Arrangement); }, [arrangement, allMeasured, cards.length]);
  // Cards that were already there when the stage opened are framed once, so none starts out of sight.
  // A canvas that opened empty has nothing to frame: what arrives later is followed as it comes, and never against your own hand.
  const framed = useRef(cards.length === 0);
  useEffect(() => { if (allMeasured && !arrangement && !framed.current) { framed.current = true; requestAnimationFrame(settle); } }, [allMeasured, arrangement]);

  return (
    <div className="canvas" ref={ref} data-tool={board.tool}
      onPointerMove={(e) => {
        if (line.current) {
          const at = toCanvas(e.clientX, e.clientY);
          line.current.push(Math.round(at.x * 10) / 10, Math.round(at.y * 10) / 10);
          live.current?.setAttribute("d", liveD(line.current));
          return;
        }
        if (erasing.current) return eraseAt(e.clientX, e.clientY);
        const d = drag.current;
        if (!d) return;
        if (d.id) dragCard(d.id, e.clientX - d.x, e.clientY - d.y); else panBy(e.clientX - d.x, e.clientY - d.y);
        drag.current = { ...d, x: e.clientX, y: e.clientY, moved: true };
      }}
      onPointerDown={(e) => {
        const t = e.target as HTMLElement;
        const head = t.closest("[data-drag]");
        // Working inside a card counts as your hand on the canvas: the view is not moved out from under you.
        hold(true);
        if (e.button !== 0 && e.button !== 1 && e.pointerType === "mouse") return;
        if (space.current || e.button === 1) {
          drag.current = { id: null, x: e.clientX, y: e.clientY };
          (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
          return;
        }
        if (draws(board.tool)) {
          const at = toCanvas(e.clientX, e.clientY);
          line.current = [at.x, at.y];
          live.current?.setAttribute("d", board.tool === "arrow" ? "" : pathOf(line.current));
          (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
          return;
        }
        if (board.tool === "erase") { erasing.current = true; eraseAt(e.clientX, e.clientY); (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); return; }
        if (board.tool === "note" && !t.closest(".card")) { addNote(toCanvas(e.clientX, e.clientY), board.colour); return; }
        if (t.closest("button, input, select, textarea, a, [contenteditable]") || (!head && t.closest(".card"))) return;
        drag.current = { id: head ? head.closest<HTMLElement>("[data-card]")!.dataset.card! : null, x: e.clientX, y: e.clientY };
        (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      }}
      // A drag moves the card or the canvas, never selects the text it passes over.
      onMouseDown={(e) => { if (drag.current) e.preventDefault(); }}
      onPointerUp={() => {
        if (line.current) { if (draws(board.tool)) keepStroke(line.current, board.tool, board.colour); line.current = null; live.current?.setAttribute("d", ""); }
        erasing.current = false;
        const d = drag.current;
        // A card you moved stays where you put it, here and on every device.
        if (d?.id && d.moved) { const at = dropCard(d.id); if (at) keepPlace(d.id, at); }
        drag.current = null; hold(false);
      }}
      onPointerCancel={() => { line.current = null; live.current?.setAttribute("d", ""); erasing.current = false; if (drag.current?.id) dropCard(drag.current.id); drag.current = null; hold(false); }}>
      <div className="canvas-plane" data-glide={c.glide || undefined} style={{ transform: `translate(${c.pan.x}px, ${c.pan.y}px) scale(${c.zoom})` }}>
        {c.sections.map((s, i) => s.topic && (
          <div key={s.key} className="canvas-section" data-hue={i % 5} style={{ transform: `translate(${s.x}px, ${s.y}px)`, width: s.w, height: s.h }}>
            <span className="canvas-section-name">{s.topic}</span>
          </div>
        ))}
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
            <div key={card.id} data-card={card.id} data-card-from={adopted[card.id]} data-spot={c.spot === card.id || undefined} className="canvas-card" style={{ transform: `translate(${p?.x ?? 0}px, ${p?.y ?? 0}px)`, visibility: p ? "visible" : "hidden", transition: settled.current.has(card.id) ? undefined : "none" }}>
              <CardView card={card} onMeasure={(w, h) => measured(card.id, w, h)} />
            </div>
          );
        })}
        <svg className="canvas-ink" aria-hidden>
          {ink.map((k) => <path key={k.id} d={strokePath(k)} stroke={INK_VAR[k.colour]} strokeWidth={k.width} data-marker={k.width >= WIDTH.marker || undefined} />)}
          <path ref={live} stroke={INK_VAR[board.colour]} strokeWidth={draws(board.tool) ? WIDTH[board.tool] : WIDTH.pen} data-marker={board.tool === "marker" || undefined} />
        </svg>
        {pending.map((one) => {
          const p = c.pos[one.id];
          return (
            <div key={one.id} data-card={one.id} data-spot={c.spot === one.id || undefined} className="canvas-card" style={{ transform: `translate(${p?.x ?? 0}px, ${p?.y ?? 0}px)`, visibility: p ? "visible" : "hidden", transition: settled.current.has(one.id) ? undefined : "none" }}>
              <PendingCardView pending={one} onMeasure={(w, h) => measured(one.id, w, h)} />
            </div>
          );
        })}
      </div>
      <Toolbar />
    </div>
  );
}
