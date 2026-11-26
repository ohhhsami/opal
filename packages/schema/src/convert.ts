// Values convert when read. A value that cannot convert is kept as it was and marked. Nothing is dropped.
import type { Field } from "./collection.ts";
import { NUMERIC, TEXTUAL } from "./collection.ts";
import { findDate, parseDate } from "./dates.ts";

export type Coerced = { value: unknown; attention?: true };

const isEmpty = (v: unknown) => v === undefined || v === null || v === "" || (Array.isArray(v) && v.length === 0);

export function toNumber(value: unknown): number | null {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value === "boolean") return value ? 1 : 0;
  if (typeof value !== "string") return null;
  const cleaned = value.replace(/[^0-9.,\-]/g, "").replace(/,(?=\d{3}\b)/g, "").replace(",", ".");
  if (!/\d/.test(cleaned)) return null;
  const n = Number.parseFloat(cleaned);
  return Number.isFinite(n) ? n : null;
}

export function toText(value: unknown): string {
  if (value === null || value === undefined) return "";
  if (typeof value === "string") return value;
  if (Array.isArray(value)) return value.map(toText).join(", ");
  if (typeof value === "object") {
    const o = value as Record<string, unknown>;
    if ("start" in o) return `${toText(o.start)} – ${toText(o.end)}`;
    if ("name" in o) return toText(o.name);
    return JSON.stringify(value);
  }
  return String(value);
}

export function coerce(value: unknown, field: Field): Coerced {
  if (isEmpty(value)) return { value: null };
  const keep: Coerced = { value, attention: true };
  const type = field.type;
  if (NUMERIC.includes(type)) {
    const n = toNumber(value);
    return n === null ? keep : { value: n };
  }
  if (TEXTUAL.includes(type)) return { value: toText(value) };
  switch (type) {
    case "date": {
      if (typeof value === "string" && parseDate(value)) return { value };
      const found = typeof value === "string" ? findDate(value) : null;
      return found ? { value: found.date } : keep;
    }
    case "date-range": {
      const o = value as { start?: unknown; end?: unknown };
      if (o && typeof o === "object" && parseDate(o.start)) return { value: { start: o.start, end: parseDate(o.end) ? o.end : o.start } };
      if (typeof value === "string" && parseDate(value)) return { value: { start: value, end: value } };
      return keep;
    }
    case "checkbox": {
      if (typeof value === "boolean") return { value };
      if (typeof value === "number") return { value: value !== 0 };
      const s = toText(value).trim().toLowerCase();
      if (["true", "yes", "y", "1", "done", "x"].includes(s)) return { value: true };
      if (["false", "no", "n", "0"].includes(s)) return { value: false };
      return keep;
    }
    case "select": {
      const id = matchOption(field, value);
      return id ? { value: id } : keep;
    }
    case "multi-select": {
      const list = Array.isArray(value) ? value : toText(value).split(",").map((s) => s.trim()).filter(Boolean);
      const ids = list.map((v) => matchOption(field, v));
      return ids.every(Boolean) ? { value: ids } : keep;
    }
    case "relation":
    case "file":
    case "image":
      return Array.isArray(value) ? { value } : typeof value === "string" || typeof value === "object" ? { value: [value] } : keep;
    case "formula":
      return { value };
  }
  return { value };
}

export function matchOption(field: Field, value: unknown): string | null {
  const s = toText(value).trim();
  const options = field.options ?? [];
  return (options.find((o) => o.id === s) ?? options.find((o) => o.name.toLowerCase() === s.toLowerCase()))?.id ?? null;
}

/** Does this raw value fit the field's type as it stands? Used to validate ops. */
export function fits(value: unknown, field: Field): boolean {
  if (isEmpty(value)) return true;
  return !coerce(value, field).attention;
}

export function formatMoney(n: number, currency = "USD"): string {
  try {
    return new Intl.NumberFormat(undefined, { style: "currency", currency, maximumFractionDigits: n % 1 === 0 ? 0 : 2 }).format(n);
  } catch {
    return `${currency} ${n}`;
  }
}

/** A number as the field wants it shown: its places, then its unit. A formula's number shows at most two places. */
export function formatNumber(n: number, field: Pick<Field, "decimals" | "unit" | "type">): string {
  const places = field.decimals ?? (field.type === "formula" ? 2 : undefined);
  const text = new Intl.NumberFormat(undefined, places === undefined ? undefined : { minimumFractionDigits: field.decimals ?? 0, maximumFractionDigits: places }).format(n);
  return field.unit ? `${text} ${field.unit}` : text;
}

/** A short human label for a value, for cells, chips and search. */
export function display(value: unknown, field: Field, labelOf?: (recordId: string) => string): string {
  const c = coerce(value, field).value;
  if (c === null || c === undefined) return "";
  switch (field.type) {
    case "money": return typeof c === "number" ? formatMoney(c, field.currency) : toText(c);
    case "number": case "rating": case "formula": return typeof c === "number" ? formatNumber(c, field) : toText(c);
    case "progress": return typeof c === "number" ? `${Math.round(c)}%` : toText(c);
    case "checkbox": return c === true ? "Yes" : c === false ? "No" : toText(c);
    case "select": return field.options?.find((o) => o.id === c)?.name ?? toText(c);
    case "multi-select": return (Array.isArray(c) ? c : [c]).map((id) => field.options?.find((o) => o.id === id)?.name ?? toText(id)).join(", ");
    case "relation": return (Array.isArray(c) ? c : [c]).map((id) => (labelOf ? labelOf(String(id)) : String(id))).join(", ");
    case "date": {
      const d = parseDate(c);
      return d ? d.toLocaleDateString(undefined, { day: "numeric", month: "short", year: d.getFullYear() === new Date().getFullYear() ? undefined : "numeric" }) : toText(c);
    }
    default: return toText(c);
  }
}
