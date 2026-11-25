// The bar over a picked set: the controls for every kind of thing in it, each showing how the first such thing
// looks, and changing all of them at once. Then grouping, layering, copying and removing. It sits above the
// set, or below it when there is no room, and never leaves the canvas.
import { Icon } from "@egg/blocks";
import { useLayoutEffect, useRef, useState } from "react";
import { useStore } from "../state.ts";
import { Aligns, Bold, Colours, Fills, Forms, Sizes, Stickers, Widths } from "./BoardControls.tsx";
import { useCanvas } from "./canvas-store.ts";
import { type Box, duplicateSelection, groupOf, groupSelection, recolour, removeSelection, restack, restyle, stepOut, useSelection } from "./selection.ts";
import { WIDTH } from "./whiteboard.ts";

export function SelectionBar({ box, view }: { box: Box; view: { w: number; h: number } }) {
  const picked = useSelection();
  const c = useCanvas();
  const ink = useStore((s) => s.ink);
  const items = useStore((s) => s.items);
  const cards = useStore((s) => s.cards);
  const [icons, setIcons] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => { const w = ref.current?.offsetWidth ?? 0; if (w !== width) setWidth(w); });
  if (picked.live) return null;
  const lines = ink.filter((k) => picked.ids.includes(k.id));
  const things = items.filter((i) => picked.ids.includes(i.id));
  const notes = cards.filter((x) => picked.ids.includes(x.id) && x.at && x.kind === "note");
  const of = (...kinds: string[]) => things.find((i) => kinds.includes(i.kind));
  const words = of("text", "shape"), shape = of("shape"), sticker = of("sticker"), bold = of("text", "shape", "section");
  const pen = lines.find((k) => k.width < WIDTH.marker);
  const first = things[0]?.colour ?? lines[0]?.colour ?? (notes[0] ? notes[0].content.tint ?? "ink" : undefined);
  const grouped = picked.ids.some((id) => groupOf(id));
  // Placed in the canvas's own frame: above the set, or below it when the top is too near.
  // Clear of the tool column at the left, and of the canvas's right edge.
  const left = Math.max(64, Math.min(view.w - 8 - width, c.pan.x + (box.x + box.w / 2) * c.zoom - width / 2));
  // A picked section's title sits above it, so the bar sits above the title.
  const above = c.pan.y + box.y * c.zoom - 18 - (things.some((i) => i.kind === "section") ? 36 : 0);
  const top = above > 64 ? above : c.pan.y + (box.y + box.h) * c.zoom + 18;
  return (
    <div ref={ref} className="board-bar chrome egg-surface" data-below={above <= 64 || undefined} style={{ left, top }} onPointerDown={(e) => e.stopPropagation()} role="toolbar" aria-label="Picked">
      {/* Inside a group, one step back out picks the whole group again. */}
      {picked.inside && <><button type="button" className="ctl" aria-label="Whole group" data-tip="Whole group  Esc" onClick={stepOut}><Icon name="chevron-left" size={15} /></button><span className="board-bar-sep" /></>}
      {first !== undefined && (lines.length || things.length || notes.length) ? <Colours value={first} onPick={recolour} /> : null}
      {pen && <><span className="board-bar-sep" /><Widths value={pen.width} onPick={(width) => restyle({ width })} /></>}
      {words && <><span className="board-bar-sep" /><Sizes value={words.size ?? "m"} onPick={(size) => restyle({ size })} /></>}
      {bold && <Bold value={bold.bold} onPick={(b) => restyle({ bold: b })} />}
      {words && <Aligns value={words.align ?? (words.kind === "shape" ? "center" : "left")} onPick={(align) => restyle({ align })} />}
      {shape && <><span className="board-bar-sep" /><Forms value={shape.shape ?? "rect"} onPick={(s) => restyle({ shape: s })} /><Fills value={shape.fill ?? "tint"} onPick={(fill) => restyle({ fill })} /></>}
      {sticker && <><span className="board-bar-sep" /><span className="board-pop-at">
        <button type="button" className="ctl" aria-label="Icon" aria-expanded={icons} onClick={() => setIcons(!icons)}><Icon name={sticker.icon ?? "star"} size={16} /></button>
        {icons && <div className="board-pop egg-surface"><Stickers value={sticker.icon} onPick={(icon) => { restyle({ icon }); setIcons(false); }} /></div>}
      </span></>}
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
