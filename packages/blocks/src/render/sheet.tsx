// The Sheet: a free grid for loose calculations. A cell shows its value at rest and its formula while edited.
// The page around it never scrolls; a tall sheet scrolls inside its own fixed height.
import { type KeyboardEvent, useMemo, useState } from "react";
import type { BlockProps } from "../core/registry.ts";
import { useSurface } from "../core/runtime.ts";
import { VIEW_ROWS } from "../defs/families/collection.ts";
import { addressOf, type Cells, columnName, displayOf, evaluateAll, isNumber, moveAddress, withCell } from "./sheet-eval.ts";

type Props = { columns: number; rows: number; cells: Cells; size?: keyof typeof VIEW_ROWS };
const range = (n: number) => Array.from({ length: n }, (_, i) => i);

export function Sheet({ c }: BlockProps<Props>) {
  const s = useSurface();
  const [cells, setCells] = useState(c.cells);
  const [seen, setSeen] = useState(c.cells);
  if (seen !== c.cells) { setSeen(c.cells); setCells(c.cells); }
  const [active, setActive] = useState<string | null>(null);
  const values = useMemo(() => evaluateAll(cells), [cells]);

  const commit = (address: string, text: string) => {
    const next = withCell(cells, address, text);
    if ((next[address] ?? "") === (cells[address] ?? "")) return;
    setCells(next);
    s.patch(c.id, { cells: next }, "Edit");
  };
  const onKey = (address: string) => (e: KeyboardEvent<HTMLInputElement>) => {
    e.stopPropagation();
    const el = e.currentTarget;
    const go = (dCol: number, dRow: number) => {
      e.preventDefault();
      const to = moveAddress(address, dCol, dRow, c.columns, c.rows);
      commit(address, el.value);
      if (to === address) return;
      // The input is about to be replaced: its late blur must not save a second time.
      el.dataset.left = "1";
      setActive(to);
    };
    if (e.key === "Enter") go(0, e.shiftKey ? -1 : 1);
    else if (e.key === "Tab") go(e.shiftKey ? -1 : 1, 0);
    else if (e.key === "ArrowDown") go(0, 1);
    else if (e.key === "ArrowUp") go(0, -1);
    else if (e.key === "ArrowLeft" && el.selectionEnd === 0) go(-1, 0);
    else if (e.key === "ArrowRight" && el.selectionStart === el.value.length) go(1, 0);
    else if (e.key === "Escape") { el.dataset.left = "1"; setActive(null); }
  };

  return (
    <div className="egg-sheet" style={{ height: `calc(var(--egg-row) * ${VIEW_ROWS[c.size ?? "medium"]})` }}>
      <div className="egg-sheet-grid" role="grid" style={{ gridTemplateColumns: `var(--egg-6) repeat(${c.columns}, minmax(calc(var(--egg-row) * 3), 1fr))` }}>
        <div className="egg-sheet-row" role="row">
          <div className="egg-sheet-head egg-sheet-side" />
          {range(c.columns).map((col) => <div key={col} className="egg-sheet-head" role="columnheader">{columnName(col)}</div>)}
        </div>
        {range(c.rows).map((row) => (
          <div key={row} className="egg-sheet-row" role="row">
            <div className="egg-sheet-side egg-num" role="rowheader">{row + 1}</div>
            {range(c.columns).map((col) => {
              const address = addressOf(col, row);
              if (address === active) return (
                <input key={address} className="egg-sheet-input" role="gridcell" aria-label={address} defaultValue={cells[address] ?? ""} maxLength={200} spellCheck={false} autoComplete="off"
                  ref={(el) => { if (el && document.activeElement !== el) { el.focus(); el.setSelectionRange(el.value.length, el.value.length); } }}
                  onKeyDown={onKey(address)}
                  onBlur={(e) => { if (e.currentTarget.dataset.left) return; commit(address, e.currentTarget.value); setActive((now) => (now === address ? null : now)); }} />
              );
              const value = values[address];
              return (
                <div key={address} className="egg-sheet-cell" role="gridcell" data-number={(value && isNumber(value)) || undefined} data-error={value?.error}
                  onClick={s.editable ? () => setActive(address) : undefined}>
                  {value ? displayOf(value) : ""}
                </div>
              );
            })}
          </div>
        ))}
      </div>
    </div>
  );
}
