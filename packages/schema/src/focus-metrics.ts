// The figures on a module's tile: the ones its focus names, or else the meters its overview already shows.
import { type Collection, fieldOf } from "./collection.ts";
import type { FocusMetric, ModuleFocus } from "./focus.ts";
import type { Component } from "./page.ts";
import type { EggRecord, QuerySpec } from "./query.ts";
import { runQuery } from "./query-eval.ts";

export const METRICS = 3;
export type MetricValue = { label: string; value: number | null; max?: number; format?: FocusMetric["format"]; currency?: string };
type Overview = { data: Record<string, QuerySpec>; components: Component[] };

/** One number, not rows and not groups. */
export const givesNumber = (q: QuerySpec | undefined): q is QuerySpec => !!q?.aggregate && !q.group;

/** The components of a page in the order they are read, from the root down. One no parent names is left out. */
function inOrder(components: Component[]): Component[] {
  const byId = new Map(components.map((c) => [c.id, c]));
  const out: Component[] = [], seen = new Set<string>();
  const ids = (v: unknown): string[] => typeof v === "string" ? [v] : Array.isArray(v) ? v.flatMap(ids) : v && typeof v === "object" ? ids((v as { child?: unknown }).child) : [];
  const visit = (id: string) => {
    const c = byId.get(id);
    if (!c || seen.has(id)) return;
    seen.add(id);
    out.push(c);
    for (const child of [...ids(c.children), ...ids(c.child)]) visit(child);
  };
  visit(byId.has("root") ? "root" : components[0]?.id ?? "");
  return out;
}

/** The meters of an overview, first ones first: each is a number against a goal, which is what a tile wants. */
export function overviewMetrics(page: Overview | undefined): FocusMetric[] {
  if (!page) return [];
  const out: FocusMetric[] = [];
  for (const c of inOrder(page.components)) {
    if (c.component !== "Meter" || typeof c.label !== "string" || typeof c.max !== "number" || !(c.max > 0)) continue;
    const path = (c.value as { "@path"?: unknown } | undefined)?.["@path"];
    const value = typeof path === "string" ? page.data[path.split("/")[2] ?? ""] : undefined;
    if (!givesNumber(value)) continue;
    out.push({ label: c.label, value, max: c.max, format: c.format as FocusMetric["format"] });
    if (out.length === METRICS) break;
  }
  return out;
}

/** What a tile shows as figures, worked out from the records. */
export function focusMetrics(focus: ModuleFocus, overview: Overview | undefined, collections: Record<string, Collection>, records: EggRecord[], now = new Date()): MetricValue[] {
  return (focus.metrics ?? overviewMetrics(overview)).slice(0, METRICS).flatMap((m) => {
    const c = collections[m.value.collection];
    if (!c || !givesNumber(m.value)) return [];
    const res = runQuery(m.value, records, { collection: c, now });
    if (res.kind !== "value") return [];
    const measure = m.value.aggregate!.field ? fieldOf(c, m.value.aggregate!.field) : undefined;
    return [{ label: m.label, value: res.value, max: m.max, format: m.format, currency: measure?.currency }];
  });
}
