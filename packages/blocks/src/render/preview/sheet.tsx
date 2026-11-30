// A spreadsheet as its sheets, one at a time behind tabs: xlsx, xls, ods, csv and tsv, read by SheetJS in the page.
import { useState } from "react";
import { bytesOf, useLoaded } from "./load.ts";

type Cell = string | number | boolean | null;
type Sheets = { name: string; rows: Cell[][]; more: boolean }[];

const MAX_ROWS = 500;
const MAX_COLS = 40;

async function readSheets(url: string): Promise<Sheets> {
  const XLSX = await import("xlsx");
  const book = XLSX.read(new Uint8Array(await bytesOf(url)), { type: "array", cellDates: true, dense: true });
  return book.SheetNames.map((name) => {
    const all = XLSX.utils.sheet_to_json<Cell[]>(book.Sheets[name]!, { header: 1, raw: false, defval: null, blankrows: false });
    const rows = all.slice(0, MAX_ROWS).map((r) => r.slice(0, MAX_COLS));
    return { name, rows, more: all.length > MAX_ROWS };
  });
}

const isNumber = (v: Cell) => typeof v === "number" || (typeof v === "string" && /^[-+]?[$€£¥]?\s?[\d,.]+%?$/.test(v.trim()) && /\d/.test(v));

export function SheetPreview({ url }: { url: string }) {
  const { value: sheets, error } = useLoaded(url, () => readSheets(url));
  const [at, setAt] = useState(0);
  if (error) return <div className="egg-preview-none">{error}</div>;
  if (!sheets) return <div className="egg-preview-wait" />;
  const sheet = sheets[Math.min(at, sheets.length - 1)];
  const [head, ...body] = sheet?.rows ?? [];
  const cols = Math.max(0, ...(sheet?.rows ?? []).map((r) => r.length));
  const fill = (r: Cell[] | undefined) => Array.from({ length: cols }, (_, i) => r?.[i] ?? null);
  return (
    <div className="egg-preview-sheet">
      <div className="egg-preview-sheet-body">
        <table className="egg-preview-table">
          {head && <thead><tr>{fill(head).map((v, i) => <th key={i}>{v === null ? "" : String(v)}</th>)}</tr></thead>}
          <tbody>{body.map((r, i) => <tr key={i}>{fill(r).map((v, j) => <td key={j} className={isNumber(v) ? "egg-num" : undefined}>{v === null ? "" : String(v)}</td>)}</tr>)}</tbody>
        </table>
      </div>
      {sheets.length > 1 && (
        <div className="egg-preview-tabs" role="tablist">
          {sheets.map((s, i) => <button key={s.name} type="button" role="tab" aria-selected={i === at} data-on={i === at || undefined} onClick={() => setAt(i)}>{s.name}</button>)}
        </div>
      )}
    </div>
  );
}
