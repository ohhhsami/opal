// The bar over a picked set: one control for each part of the look of what is in it, each opening the choices
// for that part and showing how the first such thing looks. A choice changes every picked thing it applies to.
// Then grouping, layering, copying and removing. It sits above the set, or below it when there is no room.
import { Icon } from "@egg/blocks";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useStore } from "../state.ts";
import { Aligns, Colours, Dashes, Faces, Fills, formGlyph, Forms, Heads, Marks, Pop, Sizes, Stickers, VAligns, Widths } from "./BoardControls.tsx";
import { useCanvas } from "./canvas-store.ts";
import { INK_VAR } from "./ink-colours.ts";
import { type Box, duplicateSelection, groupOf, groupSelection, recolour, removeSelection, restack, restyle, stepOut, useSelection } from "./selection.ts";
import { WIDTH } from "./whiteboard.ts";

export function SelectionBar({ box, view }: { box: Box; view: { w: number; h: number } }) {
  const picked = useSelection();
  const c = useCanvas();
  const ink = useStore((s) => s.ink);
  const items = useStore((s) => s.items);
  const cards = useStore((s) => s.cards);
  const [open, setOpen] = useState<string | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => { const w = ref.current?.offsetWidth ?? 0; if (w !== width) setWidth(w); });
  // A press anywhere else closes the open choices.
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(null); };
    addEventListener("pointerdown", away, true);
    return () => removeEventListener("pointerdown", away, true);
  }, [open]);
  if (picked.live) return null;
  const lines = ink.filter((k) => picked.ids.includes(k.id));
  const things = items.filter((i) => picked.ids.includes(i.id));
  const notes = cards.filter((x) => picked.ids.includes(x.id) && x.at && x.kind === "note");
  const of = (...kinds: string[]) => things.find((i) => kinds.includes(i.kind));
  const words = of("note", "text", "shape", "table"), marked = of("note", "text", "shape", "section"), placed = of("note", "shape"), shape = of("shape");
  const filled = of("shape", "section", "badge", "sticker"), outlined = of("shape", "section"), sticker = of("sticker"), table = of("table");
  const pen = lines.find((k) => k.width < WIDTH.marker), arrow = lines.find((k) => k.arrow), line = pen ?? lines[0];
  const first = things[0]?.colour ?? lines[0]?.colour ?? (notes[0] ? notes[0].content.tint ?? "ink" : undefined);
  const grouped = picked.ids.some((id) => groupOf(id));
  const pop = { open, onOpen: setOpen };
  // Placed in the canvas's own frame: above the set, or below it when the top is too near.
  // Clear of the tool column at the left, and of the canvas's right edge.
  const left = Math.max(64, Math.min(view.w - 8 - width, c.pan.x + (box.x + box.w / 2) * c.zoom - width / 2));
  // A picked section's title sits above it, so the bar sits above the title.
  const above = c.pan.y + box.y * c.zoom - 22 - (things.some((i) => i.kind === "section") ? 36 : 0);
  const top = above > 64 ? above : c.pan.y + (box.y + box.h) * c.zoom + 22;
  return (
    <div ref={ref} className="board-bar chrome egg-surface" data-below={above <= 64 || undefined} data-pop={top > view.h * 0.55 ? "up" : undefined} style={{ left, top }} onPointerDown={(e) => e.stopPropagation()} onDoubleClick={(e) => e.stopPropagation()} role="toolbar" aria-label="Picked">
      {/* Inside a group, one step back out picks the whole group again. */}
      {picked.inside && <><button type="button" className="ctl" aria-label="Whole group" data-tip="Whole group  Esc" onClick={stepOut}><Icon name="chevron-left" size={15} /></button><span className="board-bar-sep" /></>}
      {first !== undefined && <Pop id="colour" {...pop} label="Colour" glyph={<span className="ctl-dot" style={{ "--ink": INK_VAR[first] } as React.CSSProperties} />}><Colours value={first} onPick={recolour} /></Pop>}
      {(words || marked) && (
        <Pop id="words" {...pop} label="Words" glyph={<span className="ctl-text ctl-aa">Aa</span>}>
          {words && <Sizes auto={words.kind === "note"} value={words.font ? undefined : words.size ?? (words.kind === "note" ? "auto" : "m")} onPick={(size) => restyle({ size: size === "auto" ? undefined : size, font: undefined })} />}
          <Faces value={(words ?? marked)!.face} onPick={(face) => restyle({ face: face === "sans" ? undefined : face })} />
          {marked && <Marks value={marked} onPick={(mark, on) => restyle({ [mark]: on || undefined })} />}
          {words && <Aligns value={words.align ?? (words.kind === "text" || words.kind === "table" ? "left" : "center")} onPick={(align) => restyle({ align })} />}
          {placed && <VAligns value={placed.valign} onPick={(valign) => restyle({ valign: valign === "middle" ? undefined : valign })} />}
        </Pop>
      )}
      {filled && (
        <Pop id="shape" {...pop} label={shape ? "Shape" : "Fill"} glyph={shape ? formGlyph(shape.shape) : <span className="ctl-swatch" data-fill={filled.fill ?? (filled.kind === "badge" ? "solid" : "tint")} />}>
          {shape && <Forms value={shape.shape ?? "rect"} onPick={(s) => restyle({ shape: s })} />}
          <Fills value={filled.fill ?? (filled.kind === "badge" ? "solid" : "tint")} onPick={(fill) => restyle({ fill })} />
          {outlined && <Dashes value={outlined.stroke} onPick={(d) => restyle({ stroke: d === "solid" ? undefined : d })} />}
          {outlined && <Widths label="Outline" widths={[1, 2, 4, 6]} value={outlined.line ?? (outlined.fill === "none" ? 2 : undefined)} onPick={(w) => restyle({ line: w })} />}
        </Pop>
      )}
      {line && (
        <Pop id="line" {...pop} label="Line" glyph={<svg width="18" height="16" aria-hidden><path className="ctl-dash" d="M2 12C6 12 8 4 16 4" /></svg>}>
          {pen && <Widths value={pen.width} onPick={(w) => restyle({}, { width: w })} />}
          <Dashes value={line.dash} onPick={(dash) => restyle({}, { dash })} />
          {arrow && <Heads value={arrow.heads ?? "end"} onPick={(heads) => restyle({}, { heads })} />}
        </Pop>
      )}
      {sticker && <Pop id="icon" {...pop} label="Icon" glyph={<Icon name={sticker.icon ?? "star"} size={16} />}><Stickers value={sticker.icon} onPick={(icon) => { restyle({ icon }); setOpen(null); }} /></Pop>}
      {table && <button type="button" className="ctl" aria-label="Header row" data-tip="Header row" aria-pressed={table.header !== false} onClick={() => restyle({ header: table.header === false ? undefined : false })}><Icon name="rows-3" size={15} /></button>}
      <span className="board-bar-sep" />
      {(picked.ids.length > 1 || grouped) && <button type="button" className="ctl" aria-label={grouped ? "Ungroup" : "Group"} data-tip={grouped ? "Ungroup  ⇧⌘G" : "Group  ⌘G"} onClick={() => groupSelection(!grouped)}><Icon name={grouped ? "split" : "merge"} size={15} /></button>}
      {things.some((i) => i.kind !== "section") && <>
        <button type="button" className="ctl" aria-label="Bring to front" data-tip="To front  ]" onClick={() => restack(true)}><Icon name="arrow-up" size={15} /></button>
        <button type="button" className="ctl" aria-label="Send to back" data-tip="To back  [" onClick={() => restack(false)}><Icon name="arrow-down" size={15} /></button>
      </>}
      <button type="button" className="ctl" aria-label="Duplicate" data-tip="Duplicate  ⌘D" onClick={duplicateSelection}><Icon name="copy" size={15} /></button>
      <button type="button" className="ctl" aria-label="Delete" data-tip="Delete  ⌫" onClick={removeSelection}><Icon name="trash-2" size={15} /></button>
    </div>
  );
}
