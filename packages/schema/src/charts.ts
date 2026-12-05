import type { Collection } from "./collection.ts";
import type { QuerySpec } from "./query.ts";

// Shared by saved views, page blocks, stage cards and the tools that author them.
export const CHART_KINDS = [
  "bar", "horizontal-bar", "dot", "lollipop", "line", "step", "area",
  "running-total", "calendar-heatmap", "flow", "waterfall", "pareto", "scatter", "histogram", "pie", "donut", "treemap", "funnel", "radar", "glass-beads",
] as const;
export type ChartKind = (typeof CHART_KINDS)[number];

export const CHART_LABELS: Record<ChartKind, string> = {
  "glass-beads": "Glass beads", bar: "Column", "horizontal-bar": "Horizontal bar", dot: "Dot plot", lollipop: "Lollipop",
  "running-total": "Running total", "calendar-heatmap": "Calendar heatmap", flow: "Category flow",
  line: "Line", step: "Step line", area: "Area", waterfall: "Waterfall", pareto: "Pareto",
  scatter: "Scatter", histogram: "Histogram", pie: "Pie", donut: "Donut", treemap: "Treemap", funnel: "Funnel", radar: "Radar",
};

/** A grouped money measure carries its collection's currency across pages and stage cards. */
export function chartCurrency(query: QuerySpec | undefined, collection: Collection | undefined) {
  const measure = query?.aggregate;
  const field = collection?.fields.find((f) => f.id === measure?.field);
  return measure?.fn !== "count" && field?.type === "money" ? field.currency ?? "USD" : undefined;
}
