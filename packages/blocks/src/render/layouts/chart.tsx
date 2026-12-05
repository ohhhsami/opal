// The chart layout of a view: its rows grouped by one field and measured, drawn by GroupsChart.
import { aggregate, display, type EggRecord, fieldOf, groupKeys, groupLabel, GROUPABLE } from "@egg/schema";
import { useMemo } from "react";
import { type LayoutProps, useEgg } from "../../core/runtime.ts";
import { type ChartGroup, GroupsChart } from "./groups-chart.tsx";

export function Chart({ view, collection, rows, height }: LayoutProps) {
  const rt = useEgg();
  const settings = view.layouts.chart;
  const by = (settings ? fieldOf(collection, settings.groupBy) : undefined) ?? collection.fields.find((f) => !f.hidden && GROUPABLE.includes(f.type));
  const fn = settings?.fn ?? "count";
  const measure = settings?.measure ? fieldOf(collection, settings.measure) : undefined;
  const groups = useMemo<ChartGroup[]>(() => {
    if (!by || !rows.length) return [];
    const ctx = { collection, labelOf: rt.labelOf };
    const options = by.type === "select" || by.type === "multi-select" ? by.options ?? [] : [];
    // Options keep their defined order and their tone, so a slice matches its chip.
    const buckets = new Map<string | null, EggRecord[]>(options.map((o) => [o.id, []]));
    for (const r of rows) for (const k of groupKeys(r, by, collection)) {
      const bucket = buckets.get(k);
      if (bucket) bucket.push(r);
      else buckets.set(k, [r]);
    }
    const entries = [...buckets];
    if (by.type === "date") entries.sort(([a], [b]) => (a ?? "\uffff").localeCompare(b ?? "\uffff"));
    return entries.filter(([key, list]) => key !== null || list.length > 0).map(([key, list]) => {
      const i = options.findIndex((o) => o.id === key);
      return { key, label: groupLabel(key, by, ctx), value: aggregate(list, fn, measure, ctx), tone: options[i]?.tone };
    });
  }, [rows, by, fn, measure, collection]);
  const format = measure && fn !== "count" ? (n: number) => display(n, measure) : undefined;
  return <GroupsChart groups={groups} kind={settings?.kind ?? "bar"} height={height} target={settings?.target} format={format} />;
}
