// The one meaning of a query. The app runs it over live records; the daemon runs it after narrowing in SQL.
import type { Collection, Field } from "./collection.ts";
import { fieldOf, NUMERIC } from "./collection.ts";
import { coerce, display, toNumber, toText } from "./convert.ts";
import { inWindow, type DateWindow } from "./dates.ts";
import { evalFormula } from "./formula.ts";
import type { Condition, EggRecord, Filter, QueryResult, QuerySpec } from "./query.ts";

export type QueryContext = {
  collection: Collection;
  /** Title of a related record, for search, grouping labels and sorting by relation. */
  labelOf?: (recordId: string) => string;
  now?: Date;
};

/** A record's value for a field: stored value coerced to the field's current type, or computed for a formula. */
export function valueOf(record: EggRecord, field: Field, collection: Collection): unknown {
  if (field.type === "formula") {
    if (!field.formula) return null;
    return evalFormula(field.formula, (ref) => {
      const f = collection.fields.find((x) => x.id === ref || x.name.toLowerCase() === ref.toLowerCase());
      return f && f.id !== field.id ? valueOf(record, f, collection) : null;
    });
  }
  return coerce(record.data[field.id], field).value;
}

const blank = (v: unknown) => v === null || v === undefined || v === "" || (Array.isArray(v) && v.length === 0);

function test(record: EggRecord, c: Condition, ctx: QueryContext): boolean {
  const field = fieldOf(ctx.collection, c.field);
  if (!field) return false;
  const v = valueOf(record, field, ctx.collection);
  const list = Array.isArray(v) ? v : null;
  const eq = (x: unknown) => (list ? list.includes(x) : x === null ? blank(v) : v === x || toText(v) === toText(x));
  if (c.empty !== undefined && blank(v) !== c.empty) return false;
  if (c.is !== undefined && !eq(c.is)) return false;
  if (c.isNot !== undefined && eq(c.isNot)) return false;
  if (c.in !== undefined && !c.in.some(eq)) return false;
  if (c.contains !== undefined && !display(v, field, ctx.labelOf).toLowerCase().includes(c.contains.toLowerCase())) return false;
  if (c.within !== undefined) {
    const day = field.type === "date-range" ? (v as { start?: unknown } | null)?.start : v;
    if (!inWindow(day, c.within as DateWindow, ctx.now)) return false;
  }
  for (const op of ["gt", "gte", "lt", "lte"] as const) {
    const bound = c[op];
    if (bound === undefined) continue;
    if (blank(v)) return false;
    const numeric = typeof bound === "number";
    const a = numeric ? toNumber(v) : toText(v);
    if (a === null) return false;
    const ok = op === "gt" ? a > bound : op === "gte" ? a >= bound : op === "lt" ? a < bound : a <= bound;
    if (!ok) return false;
  }
  return true;
}

export function matches(record: EggRecord, filter: Filter | null | undefined, ctx: QueryContext): boolean {
  if (!filter) return true;
  const each = (f: Condition | Filter) => ("field" in f ? test(record, f, ctx) : matches(record, f, ctx));
  return "all" in filter ? filter.all.every(each) : filter.any.some(each);
}

function sortKey(record: EggRecord, field: Field, ctx: QueryContext): string | number | null {
  const v = valueOf(record, field, ctx.collection);
  if (blank(v)) return null;
  if (NUMERIC.includes(field.type) || typeof v === "number") return toNumber(v);
  if (field.type === "select") return field.options?.findIndex((o) => o.id === v) ?? 0;
  if (field.type === "checkbox") return v ? 1 : 0;
  if (field.type === "date-range") return toText((v as { start?: unknown }).start);
  if (field.type === "date") return toText(v);
  return display(v, field, ctx.labelOf).toLowerCase();
}

export function aggregate(rows: EggRecord[], fn: string, field: Field | undefined, ctx: QueryContext): number | null {
  if (fn === "count") return field ? rows.filter((r) => !blank(valueOf(r, field, ctx.collection))).length : rows.length;
  if (!field) return null;
  const nums = rows.map((r) => toNumber(valueOf(r, field, ctx.collection))).filter((n): n is number => n !== null);
  if (!nums.length) return fn === "sum" ? 0 : null;
  switch (fn) {
    case "sum": return nums.reduce((a, b) => a + b, 0);
    case "avg": return nums.reduce((a, b) => a + b, 0) / nums.length;
    case "min": return Math.min(...nums);
    case "max": return Math.max(...nums);
  }
  return null;
}

export function groupKeys(record: EggRecord, field: Field, collection: Collection): (string | null)[] {
  const v = valueOf(record, field, collection);
  if (blank(v)) return [null];
  if (Array.isArray(v)) return v.map((x) => toText(typeof x === "object" && x ? (x as { id?: unknown }).id : x));
  return [typeof v === "boolean" ? String(v) : toText(v)];
}

export function groupLabel(key: string | null, field: Field, ctx: QueryContext): string {
  if (key === null) return "";
  if (field.type === "checkbox") return key === "true" ? "Yes" : "No";
  return display(field.type === "relation" || field.type === "multi-select" ? [key] : key, field, ctx.labelOf);
}

/** Runs a query over the records of its collection. */
export function runQuery(spec: QuerySpec, records: EggRecord[], ctx: QueryContext): QueryResult {
  const { collection } = ctx;
  const needle = spec.search?.trim().toLowerCase();
  let rows = records.filter((r) => r.collection === collection.id && !r.deletedAt && matches(r, spec.filter, ctx));
  if (needle) {
    rows = rows.filter((r) => collection.fields.some((f) => !f.hidden && display(valueOf(r, f, collection), f, ctx.labelOf).toLowerCase().includes(needle)));
  }
  if (spec.aggregate) {
    const measure = spec.aggregate.field ? fieldOf(collection, spec.aggregate.field) : undefined;
    const by = spec.group ? fieldOf(collection, spec.group) : undefined;
    if (!by) return { kind: "value", value: aggregate(rows, spec.aggregate.fn, measure, ctx) };
    const buckets = new Map<string | null, EggRecord[]>();
    if (by.type === "select") for (const o of by.options ?? []) buckets.set(o.id, []);
    for (const r of rows) for (const k of groupKeys(r, by, collection)) buckets.set(k, [...(buckets.get(k) ?? []), r]);
    const groups = [...buckets].map(([key, list]) => ({ key, label: groupLabel(key, by, ctx), value: aggregate(list, spec.aggregate!.fn, measure, ctx) }));
    return { kind: "groups", groups };
  }
  const sorts = (spec.sort ?? []).map((s) => ({ field: fieldOf(collection, s.field), dir: s.dir === "desc" ? -1 : 1 })).filter((s) => s.field);
  const sorted = [...rows].sort((a, b) => {
    for (const s of sorts) {
      const x = sortKey(a, s.field!, ctx), y = sortKey(b, s.field!, ctx);
      if (x === y) continue;
      if (x === null) return 1;
      if (y === null) return -1;
      return (x < y ? -1 : 1) * s.dir;
    }
    return a.createdAt < b.createdAt ? -1 : a.createdAt > b.createdAt ? 1 : a.id < b.id ? -1 : 1;
  });
  return { kind: "rows", rows: spec.limit ? sorted.slice(0, spec.limit) : sorted };
}
