// The canvas surface: cards in sections by topic, panned and zoomed by the camera of the stage. Cards that are
// still being written hold their place as shimmering placeholders. The owner can draw on it, erase, and put
// things down, with the tools at its edge, and pick cards, lines and things to move, resize, copy, restyle or
// remove together.
import type { Arrangement } from "@egg/schema";
import { resolveTopics } from "@egg/voice";
import { useEffect, useMemo, useRef, useState } from "react";
import { go, useStore } from "../state.ts";
import { Minimap } from "./Minimap.tsx";
import { applyArrangement, describe, dropCard, follow, forget, hold, measured, panBy, setInkBox, settle, setView, toCanvas, useCanvas, zoomBy } from "./canvas-store.ts";
import { CardView, PendingCardView } from "./CardView.tsx";
import { INK_VAR } from "./ink-colours.ts";
import { SelectionBar } from "./SelectionBar.tsx";
import { Toolbar } from "./Toolbar.tsx";
import { arrowPath, dashOf, draws, eraseStrokes, inkBounds, keepStroke, pathOf, strokePath, strokesNear, makes, setBoard, useBoard, WIDTH, widthOf } from "./whiteboard.ts";
import { Handles } from "./Handles.tsx";
import { even, type Handle, handlesFor, keeps, type Kind, scaled, scaleFrom } from "./resize.ts";
import { edit, place, sized } from "./items.ts";
import { ItemView } from "./ItemView.tsx";
import { beginMove, type Box, clearSelection, goInside, isInk, isItem, liveBox, nudge, pick, resizeTo, select, selection, selectionBox, settleSelection, transformOf, useSelection, within } from "./selection.ts";
import "./canvas.css";
import "./items.css";

export function Canvas() {
  const cards = useStore((s) => s.cards);
  const pending = useStore((s) => s.pending);
  const adopted = useStore((s) => s.adopted);
  const target = useStore((s) => s.nav.canvasTarget);
  const arrangement = useStore((s) => s.arrangement);
  const ink = useStore((s) => s.ink);
  const things = useStore((s) => s.items);
  const board = useBoard();
  const c = useCanvas();
  /** The line being drawn, in canvas coordinates. Drawn straight into its path, not through React, so it keeps up with the hand. */
  const line = useRef<number[] | null>(null);
  const live = useRef<SVGPathElement>(null);
  const erasing = useRef(false);
  /** Space held down: any tool pans while it is, as on any whiteboard. */
  const space = useRef(false);
  useEffect(() => {
    const hasControl = (t: EventTarget | null) => !!(t as HTMLElement | null)?.closest?.("input, textarea, select, [contenteditable], button, a[href], [role=button]");
    const down = (e: KeyboardEvent) => { if (e.code === "Space" && !document.fullscreenElement && !e.defaultPrevented && !hasControl(e.target)) { e.preventDefault(); space.current = true; ref.current?.setAttribute("data-panning", ""); } };
    const up = (e: KeyboardEvent) => { if (e.code === "Space") { space.current = false; ref.current?.removeAttribute("data-panning"); } };
    addEventListener("keydown", down);
    addEventListener("keyup", up);
    return () => { removeEventListener("keydown", down); removeEventListener("keyup", up); };
  }, []);
  const liveD = (p: number[]) => (board.tool === "arrow" ? arrowPath(p, widthOf("arrow"), board.style.heads) : pathOf(p));
  const ref = useRef<HTMLDivElement>(null);
  /** What a press on the canvas is doing: panning it, moving the picked set, drawing a box to pick with, or resizing by a handle. */
  const drag = useRef<{ kind: "pan" | "move" | "pick" | "scale" | "make"; x: number; y: number; moved?: boolean; from?: { x: number; y: number }; add?: boolean; box?: Box; handle?: Handle } | null>(null);
  const [marquee, setMarquee] = useState<Box | null>(null);
  const picked = useSelection();
  // Something that left the canvas is no longer picked.
  useEffect(() => { const there = new Set([...cards.map((x) => x.id), ...ink.map((k) => k.id), ...things.map((i) => i.id)]); if (picked.ids.some((id) => !there.has(id))) select(picked.ids.filter((id) => there.has(id))); }, [cards, ink, things]);
  useEffect(() => () => clearSelection(), []);
  const box = picked.ids.length ? selectionBox(picked.ids, ink, picked.live, things) : null;
  /** What kinds of thing are picked: it decides which handles the box has, and which keep proportions. */
  const kinds: Kind[] = picked.ids.map((id) => (isInk(id) ? "ink" : things.find((i) => i.id === id)?.kind ?? "card"));
  const handles = board.tool === "move" || makes(board.tool) ? handlesFor(kinds) : [];
  /** Words alone grow with a corner: shown at their new size while it is dragged. */
  const growing = !!picked.live && scaled(picked.live) && even(picked.live);
  const known = useRef(new Set<string>());
  /** How big the canvas is on screen, for the small map. */
  const [size, setSize] = useState({ w: 800, h: 600 });

  useEffect(() => {
    const el = ref.current!;
    let seen = 0;
    const ro = new ResizeObserver(() => { setView(el.clientWidth, el.clientHeight); setSize({ w: el.clientWidth, h: el.clientHeight }); if (seen && Math.abs(seen - el.clientWidth) > 120) settle(); seen = el.clientWidth; });
    ro.observe(el);
    // Listened for on the window, and matched by position: inside a drawn panel the wheel does not always
    // arrive at this element, and a pinch that is not stopped here zooms the whole browser page instead.
    const wheel = (e: WheelEvent) => {
      if (document.fullscreenElement) return;
      const r = el.getBoundingClientRect();
      const inside = e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
      if (!inside || (e.target as Element | null)?.closest?.(".chrome, .sheet-back")) return;
      // A file's pages, sheet or text scroll inside its card while there is more of it that way.
      const inner = (e.target as Element | null)?.closest?.(".egg-preview-pages, .egg-preview-word, .egg-preview-sheet-body, .egg-preview-text, .egg-preview-markdown");
      if (inner && !e.ctrlKey && !e.metaKey && ((e.deltaY > 0 && inner.scrollTop + inner.clientHeight < inner.scrollHeight - 1) || (e.deltaY < 0 && inner.scrollTop > 0) || (e.deltaX > 0 && inner.scrollLeft + inner.clientWidth < inner.scrollWidth - 1) || (e.deltaX < 0 && inner.scrollLeft > 0))) return;
      e.preventDefault();
      if (e.ctrlKey || e.metaKey) zoomBy(Math.exp(-e.deltaY * 0.01), e.clientX - r.left, e.clientY - r.top); else panBy(-e.deltaX, -e.deltaY);
    };
    addEventListener("wheel", wheel, { passive: false, capture: true });
    return () => { ro.disconnect(); removeEventListener("wheel", wheel, { capture: true }); };
  }, []);
  // What is on the canvas, in order: the cards, then the ones still being written. Each has a topic, its own or
  // the one it follows on from, and the canvas lays them out in sections by it.
  const placed = useMemo(() => [...cards.map((x) => ({ id: x.id, topic: x.topic, nextTo: x.nextTo, at: x.at })), ...pending.map((p) => ({ id: p.id, topic: p.topic, at: undefined }))], [cards, pending]);
  useEffect(() => { const topics = resolveTopics(placed); describe(placed.map((x, order) => ({ id: x.id, topic: topics[x.id] ?? null, order, at: x.at }))); }, [placed]);
  // Fit all takes in what was drawn and put down by hand, as well as the cards.
  useEffect(() => { const boxes = [inkBounds(ink), ...things].filter((b): b is Box => !!b); setInkBox(boxes.length ? { x: Math.min(...boxes.map((b) => b.x)), y: Math.min(...boxes.map((b) => b.y)) - 40, w: Math.max(...boxes.map((b) => b.x + b.w)) - Math.min(...boxes.map((b) => b.x)), h: Math.max(...boxes.map((b) => b.y + b.h)) - Math.min(...boxes.map((b) => b.y)) + 40 } : null); }, [ink, things]);
  const eraseAt = (x: number, y: number) => { const at = toCanvas(x, y); eraseStrokes(strokesNear(ink, at.x, at.y, 10 / c.zoom)); };
  // Cards and placeholders that left the stage give up their place.
  useEffect(() => { const ids = new Set(placed.map((x) => x.id)); for (const id of known.current) if (!ids.has(id)) { forget(id); known.current.delete(id); } for (const id of ids) known.current.add(id); }, [placed]);
  // A card arrives at its place at once. Only later moves glide.
  const settled = useRef(new Set<string>());
  useEffect(() => { for (const id of Object.keys(c.pos)) settled.current.add(id); });
  // A template arranges once every card it covers has been measured.
  const allMeasured = cards.length > 0 && cards.every((x) => c.size[x.id]);
  useEffect(() => { if (arrangement && allMeasured) applyArrangement(arrangement as Arrangement); }, [arrangement, allMeasured, cards.length]);
  // Cards that were already there when the stage opened are framed once, so none starts out of sight.
  // A canvas that opened empty has nothing to frame: what arrives later is followed as it comes, and never against your own hand.
  const framed = useRef(cards.length === 0);
  useEffect(() => {
    if (!allMeasured) return;
    if (target && !cards.some((card) => card.id === target)) {
      go({ canvasTarget: undefined });
    } else if (target && c.pos[target]) {
      framed.current = true;
      follow(target);
      go({ canvasTarget: undefined });
    } else if (!target && !arrangement && !framed.current) {
      framed.current = true;
      requestAnimationFrame(settle);
    }
  }, [allMeasured, arrangement, target, cards, c.pos]);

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
        // A press becomes a move only once the hand has really moved: a click, or a click into a card's words,
        // never shifts or pins anything.
        if ((d.kind === "move" || d.kind === "scale") && !d.moved && Math.hypot(e.clientX - d.x, e.clientY - d.y) < 5) return;
        if (d.kind === "pan") panBy(e.clientX - d.x, e.clientY - d.y);
        else if (d.kind === "move") nudge(e.clientX - d.x, e.clientY - d.y, c.zoom);
        else if (d.kind === "pick" || d.kind === "make") { const a = d.from!, b = toCanvas(e.clientX, e.clientY); setMarquee({ x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(b.x - a.x), h: Math.abs(b.y - a.y) }); }
        else if (d.kind === "scale" && d.box && d.handle) resizeTo(scaleFrom(d.handle, d.box, toCanvas(e.clientX, e.clientY), e.shiftKey || keeps(kinds, d.handle)));
        drag.current = { ...d, x: e.clientX, y: e.clientY, moved: true };
      }}
      onPointerDown={(e) => {
        if (document.fullscreenElement) return;
        const t = e.target as HTMLElement;
        const head = t.closest("[data-drag]");
        // Working inside a card counts as your hand on the canvas: the view is not moved out from under you.
        hold(true);
        if (e.button !== 0 && e.button !== 1 && e.pointerType === "mouse") return;
        if (space.current || e.button === 1) {
          drag.current = { kind: "pan", x: e.clientX, y: e.clientY };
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
        const capture = () => (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
        // A handle on the box around the picked set resizes it. It comes before making, so a badge or a sticker
        // just put down can be resized while its tool is still in hand.
        const handle = t.closest<HTMLElement>("[data-handle]")?.dataset.handle as Handle | undefined;
        if (handle && box) { drag.current = { kind: "scale", x: e.clientX, y: e.clientY, box, handle }; capture(); e.preventDefault(); return; }
        // A thing is made where it is pressed; a shape, section or table can be dragged out to its size.
        if (makes(board.tool) && !t.closest(".card, .table-grow")) {
          const at = toCanvas(e.clientX, e.clientY);
          if (sized(board.tool)) { drag.current = { kind: "make", x: e.clientX, y: e.clientY, from: at }; capture(); }
          else { const made = place(board.tool, board, at, null); select([made.id]); if (board.tool !== "badge" && board.tool !== "sticker") setBoard({ tool: "move" }); }
          e.preventDefault();
          return;
        }
        if (t.closest('button, input, select, textarea, a, [contenteditable]:not([contenteditable="false"])') || (!head && t.closest(".card"))) return;
        // A press anywhere else ends the typing: the canvas keeps the press, so the words would never lose focus by themselves.
        const typed = document.activeElement as HTMLElement | null;
        if (typed?.isContentEditable && e.currentTarget.contains(typed)) typed.blur();
        // A section's heading takes the whole section: every card in it moves together.
        const heading = t.closest<HTMLElement>("[data-section]")?.dataset.section;
        const whole = heading ? c.sections.find((x) => x.key === heading)?.ids.filter((id) => cards.some((x) => x.id === id)) : undefined;
        if (whole?.length) { select(whole); drag.current = { kind: "move", x: e.clientX, y: e.clientY }; capture(); e.preventDefault(); return; }
        // A card is taken by its head or grip, a thing anywhere on it, a line by touching it. Each joins the
        // picked set, with its group, and moves with it. A section takes what is inside it along.
        const at = toCanvas(e.clientX, e.clientY);
        const hit = head ? head.closest<HTMLElement>("[data-card]")!.dataset.card! : t.closest<HTMLElement>("[data-item]")?.dataset.item ?? strokesNear(ink, at.x, at.y, 6 / c.zoom).at(-1);
        if (hit) { pick(hit, e.shiftKey); if (!e.shiftKey) beginMove(); drag.current = { kind: "move", x: e.clientX, y: e.clientY }; capture(); e.preventDefault(); return; }
        // On empty canvas a finger pans; a mouse or pen draws a box to pick with.
        if (e.pointerType === "touch") { drag.current = { kind: "pan", x: e.clientX, y: e.clientY }; capture(); return; }
        if (!e.shiftKey) clearSelection();
        drag.current = { kind: "pick", x: e.clientX, y: e.clientY, from: at, add: e.shiftKey };
        capture();
      }}
      // A drag moves the card or the canvas, never selects the text it passes over.
      onMouseDown={(e) => { if (drag.current) e.preventDefault(); }}
      onPointerUp={() => {
        if (line.current) { if (draws(board.tool)) keepStroke(line.current, board.tool, board.colour); line.current = null; live.current?.setAttribute("d", ""); }
        erasing.current = false;
        const d = drag.current;
        // What you moved stays where you put it, here and on every device.
        if ((d?.kind === "move" || d?.kind === "scale") && d.moved) settleSelection();
        if (d?.kind === "make" && makes(board.tool)) { const made = place(board.tool, board, d.from!, marquee); select([made.id]); setBoard({ tool: "move" }); }
        if (d?.kind === "pick" && marquee) { const got = within(marquee, ink); select(d.add ? [...selection().ids, ...got] : got); }
        setMarquee(null);
        drag.current = null; hold(false);
      }}
      // A double-click goes one level into a group; on words, a section's title or a table's cell, it types.
      onDoubleClick={(e) => {
        // The press was captured by the canvas, so the click is the canvas's: what is under the pointer is looked up.
        const t = (document.elementFromPoint(e.clientX, e.clientY) ?? e.target) as HTMLElement;
        const id = t.closest<HTMLElement>("[data-item]")?.dataset.item ?? t.closest<HTMLElement>("[data-card]")?.dataset.card;
        if (!id || goInside(id)) return;
        const item = things.find((i) => i.id === id);
        if (!item) return;
        const cell = t.closest<HTMLElement>("[data-cell]")?.dataset.cell?.split("-").map(Number) as [number, number] | undefined;
        if (item.kind === "table") edit(id, cell ?? [0, 0]); else if (item.kind !== "sticker") edit(id);
      }}
      onPointerCancel={() => { line.current = null; live.current?.setAttribute("d", ""); erasing.current = false; if (drag.current?.kind === "move") for (const id of selection().ids) if (!isInk(id) && !isItem(id)) dropCard(id); setMarquee(null); drag.current = null; hold(false); }}>
      <div className="canvas-plane" data-glide={c.glide || undefined} style={{ transform: `translate(${c.pan.x}px, ${c.pan.y}px) scale(${c.zoom})` }}>
        {c.sections.map((s, i) => s.topic && (
          <div key={s.key} className="canvas-section" data-hue={i % 5} style={{ transform: `translate(${s.x}px, ${s.y}px)`, width: s.w, height: s.h }}>
            <span className="canvas-section-name" data-section={s.key} title={s.topic}><span>{s.topic}</span></span>
          </div>
        ))}
        {/* Sections lie beneath everything; the rest of what was put down by hand lies above the cards. */}
        {things.filter((i) => i.kind === "section").map((i) => { const on = picked.ids.includes(i.id); return <ItemView key={i.id} item={i} box={on ? liveBox(i, picked.live) : i} picked={on} />; })}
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
            <div key={card.id} data-card={card.id} data-card-from={adopted[card.id]} data-spot={c.spot === card.id || undefined} data-picked={picked.ids.includes(card.id) || undefined} className="canvas-card" style={{ transform: `translate(${p?.x ?? 0}px, ${p?.y ?? 0}px)`, visibility: p ? "visible" : "hidden", transition: settled.current.has(card.id) ? undefined : "none" }}>
              <CardView card={card} onMeasure={(w, h) => measured(card.id, w, h)} />
            </div>
          );
        })}
        {things.filter((i) => i.kind !== "section").sort((a, b) => (a.z ?? 0) - (b.z ?? 0)).map((i) => { const on = picked.ids.includes(i.id); return <ItemView key={i.id} item={i} box={on ? liveBox(i, picked.live) : i} picked={on} resizing={on && growing} />; })}
        <svg className="canvas-ink" aria-hidden>
          {ink.filter((k) => !picked.ids.includes(k.id)).map((k) => <path key={k.id} d={strokePath(k)} stroke={INK_VAR[k.colour]} strokeWidth={k.width} strokeDasharray={dashOf(k)} data-marker={k.width >= WIDTH.marker || undefined} />)}
          {/* Picked lines carry a soft halo, and move and scale together while your hand is on them. */}
          <g transform={transformOf(picked.live)}>
            {ink.filter((k) => picked.ids.includes(k.id)).map((k) => <path key={`halo-${k.id}`} className="ink-halo" d={strokePath(k)} strokeWidth={k.width + 10 / c.zoom} />)}
            {ink.filter((k) => picked.ids.includes(k.id)).map((k) => <path key={k.id} d={strokePath(k)} stroke={INK_VAR[k.colour]} strokeWidth={k.width} strokeDasharray={dashOf(k)} data-marker={k.width >= WIDTH.marker || undefined} />)}
          </g>
          <path ref={live} stroke={INK_VAR[board.colour]} strokeWidth={draws(board.tool) ? widthOf(board.tool) : WIDTH.pen} strokeDasharray={draws(board.tool) && board.tool !== "marker" ? dashOf({ width: widthOf(board.tool), dash: board.style.dash }) : undefined} data-marker={board.tool === "marker" || undefined} />
        </svg>
        {box && <div className="board-box" style={{ transform: `translate(${box.x - 8 / c.zoom}px, ${box.y - 8 / c.zoom}px)`, width: box.w + 16 / c.zoom, height: box.h + 16 / c.zoom, borderWidth: 1.5 / c.zoom, borderRadius: 12 / c.zoom }} />}
        {box && handles.length > 0 && <Handles box={box} zoom={c.zoom} handles={handles} />}
        {marquee && <div className="board-marquee" style={{ transform: `translate(${marquee.x}px, ${marquee.y}px)`, width: marquee.w, height: marquee.h, borderWidth: 1 / c.zoom }} />}
        {pending.map((one) => {
          const p = c.pos[one.id];
          return (
            <div key={one.id} data-card={one.id} data-spot={c.spot === one.id || undefined} className="canvas-card" style={{ transform: `translate(${p?.x ?? 0}px, ${p?.y ?? 0}px)`, visibility: p ? "visible" : "hidden", transition: settled.current.has(one.id) ? undefined : "none" }}>
              <PendingCardView pending={one} onMeasure={(w, h) => measured(one.id, w, h)} />
            </div>
          );
        })}
      </div>
      {box && board.tool === "move" && <SelectionBar box={box} view={{ w: ref.current?.clientWidth ?? 800, h: ref.current?.clientHeight ?? 600 }} />}
      <Toolbar />
      <Minimap view={size} />
    </div>
  );
}
