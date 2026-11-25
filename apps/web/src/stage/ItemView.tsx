// One thing the owner put on the canvas: words, a shape with words in it, a section with its title, a table, a
// numbered badge or an icon sticker. Words are typed in place: a new thing opens for typing at once, and a
// double-click opens one again. Enter or a click away keeps them; Escape too.
import { Icon } from "@egg/blocks";
import type { BoardItem } from "@egg/schema";
import { type CSSProperties, useEffect, useRef, useSyncExternalStore } from "react";
import { getState } from "../state.ts";
import { edit, editing, leaveText, onEditing, reshape, saveItem } from "./items.ts";
import type { Box } from "./selection.ts";
import { INK_VAR } from "./ink-colours.ts";

export const FONT = { s: 14, m: 18, l: 26, xl: 40 } as const;
const useEditing = () => useSyncExternalStore(onEditing, editing);

/** Words that can be typed into when this thing is being edited. */
function Words({ item, className, multiline = true }: { item: BoardItem; className: string; multiline?: boolean }) {
  const now = useEditing();
  const on = now?.id === item.id;
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!on) return;
    let tries = 0, raf = 0;
    // Tried again for a few frames: it cannot take focus until it has been drawn as typable.
    const go = () => {
      const el = ref.current;
      if (!el) return;
      el.focus();
      if (document.activeElement !== el) { if (++tries < 30) raf = requestAnimationFrame(go); return; }
      const range = document.getSelection();
      range?.selectAllChildren(el);
      range?.collapseToEnd();
    };
    raf = requestAnimationFrame(go);
    return () => cancelAnimationFrame(raf);
    // Every request to type is a new one, even for the same thing, so a second double-click focuses again.
  }, [on ? now : null]);
  return (
    <div key={item.text ?? ""} ref={ref} className={className} contentEditable={on ? "plaintext-only" : false} suppressContentEditableWarning spellCheck={false} role={on ? "textbox" : undefined}
      onKeyDown={(e) => { if (e.key === "Escape" || (e.key === "Enter" && (!multiline || !e.shiftKey))) { e.preventDefault(); e.stopPropagation(); e.currentTarget.blur(); } }}
      onBlur={(e) => {
        const text = (e.currentTarget.innerText ?? "").replace(/\n$/, "");
        // Words decide a text's height: what you see is what is picked.
        if (item.kind === "text") { const h = Math.max(24, Math.round(e.currentTarget.offsetHeight)); if (Math.abs(h - item.h) > 2 && text.trim()) saveItem(item.id, { h }); }
        leaveText(item.id, text);
        if (editing()?.id === item.id) edit(null);
      }}>
      {item.text}
    </div>
  );
}

function Shape({ item }: { item: BoardItem }) {
  const { w, h } = item, s = 1.5;
  const form = item.shape === "ellipse" ? <ellipse cx={w / 2} cy={h / 2} rx={w / 2 - s} ry={h / 2 - s} />
    : item.shape === "diamond" ? <polygon points={`${w / 2},${s} ${w - s},${h / 2} ${w / 2},${h - s} ${s},${h / 2}`} strokeLinejoin="round" />
    : <rect x={s} y={s} width={w - 2 * s} height={h - 2 * s} rx={Math.min(14, w / 6, h / 6)} />;
  const wash = `wash-${item.id}`;
  return (
    <svg className="item-shape" width={w} height={h} data-fill={item.fill ?? "tint"} aria-hidden>
      <defs><linearGradient id={wash} x1="0" y1="0" x2="1" y2="1"><stop offset="0" className="wash-a" /><stop offset="1" className="wash-b" /></linearGradient></defs>
      <g style={{ fill: item.fill === "none" ? "transparent" : `url(#${wash})` }}>{form}</g>
    </svg>
  );
}

function Table({ item }: { item: BoardItem }) {
  const now = useEditing();
  const on = now?.id === item.id;
  const cells = item.cells ?? [];
  const ref = useRef<HTMLTableElement>(null);
  // The cell that was double-clicked, or the first, is typed into at once.
  // It cannot take focus until it has been drawn as typable, so it is tried again for a few frames.
  useEffect(() => {
    if (!on || !now?.cell) return;
    let tries = 0, raf = 0;
    const go = () => { const el = ref.current?.querySelector<HTMLElement>(`[data-cell="${now.cell![0]}-${now.cell![1]}"]`); el?.focus(); if (document.activeElement !== el && ++tries < 30) raf = requestAnimationFrame(go); };
    raf = requestAnimationFrame(go);
    return () => cancelAnimationFrame(raf);
  }, [on ? now : null]);
  // Built on the newest cells, so moving from cell to cell keeps every one typed.
  const save = (r: number, c: number, text: string) => {
    const latest = getState().items.find((i) => i.id === item.id)?.cells ?? cells;
    if ((latest[r]?.[c] ?? "") !== text) saveItem(item.id, { cells: latest.map((row, i) => row.map((v, j) => (i === r && j === c ? text.slice(0, 200) : v))) });
  };
  const move = (from: HTMLElement, r: number, c: number) => { const cols = cells[0]?.length ?? 1; const n = r * cols + c; const next = ref.current?.querySelector<HTMLElement>(`[data-cell="${Math.floor(n / cols)}-${n % cols}"]`); if (next) { from.blur(); next.focus(); } };
  return (
    <table className="item-table" ref={ref}>
      <tbody>
        {cells.map((row, r) => (
          <tr key={r} style={{ height: item.h / cells.length }}>
            {row.map((v, c) => (
              <td key={`${c}:${v}`} data-cell={`${r}-${c}`} contentEditable={on ? "plaintext-only" : false} suppressContentEditableWarning spellCheck={false} tabIndex={on ? 0 : -1}
                onKeyDown={(e) => {
                  const cols = row.length;
                  if (e.key === "Tab") { e.preventDefault(); const n = r * cols + c + (e.shiftKey ? -1 : 1); if (n >= 0 && n < cells.length * cols) move(e.currentTarget, Math.floor(n / cols), n % cols); }
                  else if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); if (r + 1 < cells.length) move(e.currentTarget, r + 1, c); else e.currentTarget.blur(); }
                  else if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); e.currentTarget.blur(); edit(null); }
                }}
                onBlur={(e) => { save(r, c, e.currentTarget.innerText.trim()); requestAnimationFrame(() => { if (!ref.current?.contains(document.activeElement) && editing()?.id === item.id) edit(null); }); }}>
                {v}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** The + and − that grow and shrink a picked table. */
export function TableGrow({ item }: { item: BoardItem }) {
  const b = (what: "row+" | "col+" | "row-" | "col-", icon: string, label: string) => (
    <button type="button" className="table-grow" data-grow={what} aria-label={label} onPointerDown={(e) => e.stopPropagation()} onClick={() => reshape(item.id, what)}><Icon name={icon} size={12} /></button>
  );
  return <>{b("col+", "plus", "Add column")}{b("col-", "x", "Remove column")}{b("row+", "plus", "Add row")}{b("row-", "x", "Remove row")}</>;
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
  }, [item.kind, item.h, item.text, item.size]);
  return ref;
}

export function ItemView({ item, box, picked }: { item: BoardItem; box: Box; picked: boolean }) {
  const style = { transform: `translate(${box.x}px, ${box.y}px)`, width: box.w, height: item.kind === "text" ? undefined : box.h, minHeight: item.kind === "text" ? box.h : undefined, "--ink": INK_VAR[item.colour], "--tint": item.colour === "ink" ? "var(--egg-accent)" : INK_VAR[item.colour], "--font": `${FONT[item.size ?? "m"]}px` } as CSSProperties;
  const textRef = useTextHeight(item);
  const common = { "data-item": item.id, "data-kind": item.kind, "data-picked": picked || undefined, "data-bold": item.bold || undefined, "data-align": item.align } as const;
  switch (item.kind) {
    case "section": return (
      <div className="item item-section" {...common} data-item={undefined} style={style}>
        <div className="item-section-tab" data-item={item.id}><Words item={item} className="item-section-title" multiline={false} /></div>
      </div>
    );
    case "text": return <div ref={textRef} className="item item-text" {...common} style={{ ...style, minHeight: undefined }}><Words item={item} className="item-words" /></div>;
    case "shape": return <div className="item item-box" {...common} style={style}><Shape item={item} /><Words item={item} className="item-words" /></div>;
    case "table": return <div className="item item-tablewrap" {...common} style={style}><Table item={item} />{picked && <TableGrow item={item} />}</div>;
    case "badge": return <div className="item item-badge" {...common} style={style}><span>{item.n}</span></div>;
    case "sticker": return <div className="item item-sticker" {...common} style={style}><Icon name={item.icon ?? "star"} size={Math.round(box.w * 0.5)} filled /></div>;
  }
}
