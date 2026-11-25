// A table the owner put on the canvas: cells typed in place, Tab and Enter moving between them, and the + and ×
// that grow and shrink it when it is picked.
import { Icon } from "@egg/blocks";
import type { BoardItem } from "@egg/schema";
import { useEffect, useRef, useSyncExternalStore } from "react";
import { getState } from "../state.ts";
import { edit, editing, onEditing, reshape, saveItem } from "./items.ts";

export function Table({ item }: { item: BoardItem }) {
  const now = useSyncExternalStore(onEditing, editing);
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

/** The + and × that grow and shrink a picked table. */
export function TableGrow({ item }: { item: BoardItem }) {
  const b = (what: "row+" | "col+" | "row-" | "col-", icon: string, label: string) => (
    <button type="button" className="table-grow" data-grow={what} aria-label={label} onPointerDown={(e) => e.stopPropagation()} onClick={() => reshape(item.id, what)}><Icon name={icon} size={12} /></button>
  );
  return <>{b("col+", "plus", "Add column")}{b("col-", "x", "Remove column")}{b("row+", "plus", "Add row")}{b("row-", "x", "Remove row")}</>;
}
