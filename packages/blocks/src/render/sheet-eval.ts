// The Sheet's cell logic, with no React in it. A cell holds text, a number, or a formula that starts with "=".
// Formulas run on Egg's own evaluator; this file only adds cell addresses, ranges and cycle protection.
import { evalFormula, parseFormula, toText } from "@egg/schema";

export type Cells = Record<string, string>;
export type Computed = { value: unknown; error?: "cycle" | "syntax" | "name" };

const ADDRESS = /^([A-L])([1-9][0-9]?)$/;
const NUMERIC = /^-?(?:0|[1-9]\d*)(?:\.\d+)?$/;

export const columnName = (col: number): string => String.fromCharCode(65 + col);
export const addressOf = (col: number, row: number): string => `${columnName(col)}${row + 1}`;

/** "B3" becomes { col: 1, row: 2 }. Anything that is not a cell address is null. */
export function parseAddress(address: string): { col: number; row: number } | null {
  const m = ADDRESS.exec(address.toUpperCase());
  return m ? { col: m[1]!.charCodeAt(0) - 65, row: Number(m[2]) - 1 } : null;
}

/** The neighbour of a cell, kept inside the grid. */
export function moveAddress(address: string, dCol: number, dRow: number, columns: number, rows: number): string {
  const at = parseAddress(address) ?? { col: 0, row: 0 };
  const clamp = (n: number, max: number) => Math.min(Math.max(n, 0), max - 1);
  return addressOf(clamp(at.col + dCol, columns), clamp(at.row + dRow, rows));
}

/** Rewrites every range outside a quoted string into its cells: "sum(A1:B2)" becomes "sum(A1,A2,B1,B2)". */
export function expandRanges(formula: string): string {
  return formula.replace(/("[^"]*"|'[^']*')|\b([A-Za-z])([1-9][0-9]?)\s*:\s*([A-Za-z])([1-9][0-9]?)\b/g, (all, quoted, c1, r1, c2, r2) => {
    if (quoted !== undefined) return all;
    const a = parseAddress(`${c1}${r1}`), b = parseAddress(`${c2}${r2}`);
    if (!a || !b) return all;
    const out: string[] = [];
    for (let col = Math.min(a.col, b.col); col <= Math.max(a.col, b.col); col++)
      for (let row = Math.min(a.row, b.row); row <= Math.max(a.row, b.row); row++) out.push(addressOf(col, row));
    return out.join(",");
  });
}

const settle = (value: unknown): unknown => (typeof value === "string" && NUMERIC.test(value.trim()) ? Number(value) : value);

/**
 * Returns a function that computes any cell. Results are remembered, so a cell read by many formulas is
 * computed once. A cell that reads itself, directly or through others, is an error and so is every cell
 * that reads it.
 */
export function evaluator(cells: Cells): (address: string) => Computed {
  const done = new Map<string, Computed>();
  const visiting = new Set<string>();
  const compute = (address: string): Computed => {
    const known = done.get(address);
    if (known) return known;
    if (visiting.has(address)) return { value: null, error: "cycle" };
    const source = (cells[address] ?? "").trim();
    let result: Computed;
    if (!source.startsWith("=")) result = { value: source === "" ? null : settle(source) };
    else {
      visiting.add(address);
      result = formula(source.slice(1));
      visiting.delete(address);
    }
    done.set(address, result);
    return result;
  };
  const formula = (source: string): Computed => {
    const expanded = expandRanges(source);
    try { parseFormula(expanded); } catch { return { value: null, error: "syntax" }; }
    let error: Computed["error"];
    const value = evalFormula(expanded, (ref) => {
      const at = parseAddress(ref);
      if (!at) { error ??= "name"; return null; }
      const cell = compute(addressOf(at.col, at.row));
      if (cell.error) error ??= cell.error;
      return cell.value;
    });
    return error ? { value: null, error } : { value: settle(value) };
  };
  return compute;
}

/** Every cell that has content, computed. */
export function evaluateAll(cells: Cells): Record<string, Computed> {
  const compute = evaluator(cells);
  return Object.fromEntries(Object.keys(cells).map((a) => [a, compute(a)]));
}

export const isNumber = (c: Computed): boolean => typeof c.value === "number";

/** What a cell shows at rest. */
export function displayOf(c: Computed): string {
  if (c.error) return "#";
  if (typeof c.value === "number") return Number.isFinite(c.value) ? String(Math.round(c.value * 1e6) / 1e6) : "";
  return toText(c.value);
}

/** The cells after one edit. An emptied cell is removed, so the stored record stays small. */
export function withCell(cells: Cells, address: string, text: string): Cells {
  const next = { ...cells };
  const clean = text.trim().slice(0, 200);
  if (clean) next[address] = clean; else delete next[address];
  return next;
}
