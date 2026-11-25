// One thing the owner put on the canvas: a sticky note, words, a shape with words in it, a section with its
// title, a table, a numbered badge or an icon sticker.
import { Icon } from "@egg/blocks";
import type { BoardItem } from "@egg/schema";
import { type CSSProperties, useEffect, useRef } from "react";
import { editing, saveItem } from "./items.ts";
import { INK_VAR } from "./ink-colours.ts";
import { Table, TableGrow } from "./ItemTable.tsx";
import { Words } from "./ItemWords.tsx";
import { fontOf } from "./look.ts";
import type { Box } from "./resize.ts";
import { shapePath } from "./shapes.ts";
import { dashOf } from "./whiteboard.ts";

function Shape({ item, w, h }: { item: BoardItem; w: number; h: number }) {
  const line = item.line ?? (item.fill === "none" ? 2 : 1.5);
  const wash = `wash-${item.id}`;
  return (
    <svg className="item-shape" width={w} height={h} data-fill={item.fill ?? "tint"} aria-hidden>
      <defs><linearGradient id={wash} x1="0" y1="0" x2="1" y2="1"><stop offset="0" className="wash-a" /><stop offset="1" className="wash-b" /></linearGradient></defs>
      <path d={shapePath(item.shape, w, h, Math.max(1, line / 2))} strokeLinejoin="round" strokeLinecap="round" strokeWidth={line} strokeDasharray={dashOf({ width: Math.max(line, 1.5), dash: item.stroke })} style={{ fill: item.fill === "none" ? "transparent" : `url(#${wash})` }} />
    </svg>
  );
}

/** Words decide a text's height: when they grow or shrink, so does what is picked, once typing is done. */
function useTextHeight(item: BoardItem) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || item.kind !== "text") return;
    const ro = new ResizeObserver(() => { const h = Math.round(el.offsetHeight); if (Math.abs(h - item.h) > 2 && editing()?.id !== item.id && item.text) saveItem(item.id, { h }); });
    ro.observe(el);
    return () => ro.disconnect();
  }, [item.kind, item.h, item.text, item.size, item.font, item.face, item.bold]);
  return ref;
}

export function ItemView({ item, box, picked, resizing = false }: { item: BoardItem; box: Box; picked: boolean; resizing?: boolean }) {
  const textRef = useTextHeight(item);
  // While a corner is dragged, words alone are shown at the size they will have.
  const font = item.kind === "text" && resizing ? fontOf(item) * (box.w / Math.max(1, item.w)) : fontOf(item);
  const tint = item.colour === "ink" ? "var(--egg-accent)" : INK_VAR[item.colour];
  const style = { transform: `translate(${box.x}px, ${box.y}px)`, width: box.w, height: item.kind === "text" ? undefined : box.h, "--ink": INK_VAR[item.colour], "--tint": tint, "--font": `${font}px`, "--h": `${box.h}px`, "--line": `${item.line ?? 1.5}px`, "--fold": `${Math.round(Math.max(12, Math.min(26, Math.min(box.w, box.h) * 0.12)))}px` } as CSSProperties;
  const common = { "data-item": item.id, "data-kind": item.kind, "data-picked": picked || undefined, "data-bold": item.bold || undefined, "data-italic": item.italic || undefined, "data-underline": item.underline || undefined, "data-strike": item.strike || undefined, "data-align": item.align, "data-valign": item.valign, "data-face": item.face, "data-fill": item.fill, "data-stroke": item.stroke } as const;
  switch (item.kind) {
    case "section": return (
      <div className="item item-section" {...common} data-item={undefined} style={style}>
        <div className="item-section-tab" data-item={item.id}><Words item={item} className="item-section-title" multiline={false} /></div>
      </div>
    );
    case "note": return (
      <div className="item item-note" {...common} style={style}>
        <div className="note-paper"><Words item={item} className="item-words" fits={!item.size && !item.font} /></div>
        <i className="note-fold" />
      </div>
    );
    case "text": return <div ref={textRef} className="item item-text" {...common} style={style}><Words item={item} className="item-words" /></div>;
    case "shape": return <div className="item item-box" {...common} data-shape={item.shape ?? "rect"} style={style}><Shape item={item} w={box.w} h={box.h} /><Words item={item} className="item-words" /></div>;
    case "table": return <div className="item item-tablewrap" {...common} data-header={item.header === false ? "off" : undefined} style={{ ...style, "--font": `${item.font ?? ({ s: 12, m: 14, l: 18, xl: 24 } as const)[item.size ?? "m"]}px` } as CSSProperties}><Table item={item} />{picked && <TableGrow item={item} />}</div>;
    case "badge": { const said = item.text?.trim(); return <div className="item item-badge" {...common} data-long={(said ?? String(item.n ?? "")).length > 2 || undefined} style={style}><Words item={item} className="item-badge-n" multiline={false} shown={String(item.n ?? "")} /></div>; }
    case "sticker": return <div className="item item-sticker" {...common} style={style}><Icon name={item.icon ?? "star"} size={Math.round(box.w * (item.fill === "none" ? 0.86 : 0.5))} filled /></div>;
  }
}
