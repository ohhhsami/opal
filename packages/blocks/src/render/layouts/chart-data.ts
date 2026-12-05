import type { ChartKind, Option } from "@egg/schema";

export type ChartGroup = { key: string | null; label: string; value: number | null; tone?: string };
const groupColours = ["var(--egg-opal-violet)", "var(--egg-opal-cool)", "var(--egg-opal-pink)", "var(--egg-opal-base)",
  "color-mix(in oklab, var(--egg-opal-cool) 60%, var(--egg-tone-green))",
  "color-mix(in oklab, var(--egg-opal-pink) 60%, var(--egg-tone-amber))"];
export function groupFill(key: string | null, tone?: string) {
  if (tone) return `var(--egg-tone-${tone})`;
  let hash = 0;
  for (const char of key ?? "") hash = (Math.imul(hash, 31) + char.charCodeAt(0)) >>> 0;
  return groupColours[hash % groupColours.length]!;
}
const categorical: ChartKind[] = ["bar", "horizontal-bar", "dot", "lollipop", "pareto", "radar", "pie", "donut", "treemap", "funnel", "flow", "glass-beads"];
const proportional: ChartKind[] = ["glass-beads", "flow", "pareto", "pie", "donut", "treemap", "funnel", "radar"];

function isoDate(key: string) {
  const date = new Date(key + "T00:00:00Z");
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === key;
}

export function chartData(groups: ChartGroup[], kind: ChartKind, options: readonly Option[] = []) {
  const tones = new Map(options.map((o) => [o.id, o.tone]));
  const rows = groups.map((group) => ({
    key: group.key,
    day: /^\d{4}-\d{2}-\d{2}$/.test(group.key ?? "") && isoDate(group.key!) ? group.key : null,
    x: group.key?.trim() && Number.isFinite(Number(group.key)) ? Number(group.key) : null,
    label: group.label || "–",
    value: Number.isFinite(group.value) ? group.value : null,
    fill: categorical.includes(kind) ? groupFill(group.key, group.tone ?? tones.get(group.key ?? "")) : "var(--egg-chart-trace)",
  }));
  const finite = rows.filter((row) => row.value !== null);
  let message = "";
  if (!finite.length) message = "No values";
  else if (kind === "calendar-heatmap" && (!finite.some((row) => row.day) || finite.some((row) => row.key !== null && !row.day))) message = "Group by date";
  else if (kind === "running-total" && finite.some((row) => row.day) && finite.some((row) => !row.day)) message = "Date needed for every amount";
  else if (kind === "scatter" && finite.some((row) => row.x === null)) message = "Choose a numeric grouping field";
  else if (proportional.includes(kind)) {
    if (finite.some((row) => row.value! < 0)) message = "Needs nonnegative values";
    else if (finite.every((row) => row.value === 0)) message = "No positive values";
    else if (kind === "radar" && (finite.length < 3 || finite.length !== rows.length)) message = "Needs three or more measured groups";
  }
  const ordered = proportional.includes(kind) || kind === "scatter" ? finite : rows;
  if (["line", "step", "area", "running-total", "calendar-heatmap"].includes(kind) && ordered.every((row) => row.day)) {
    ordered.sort((a, b) => a.day!.localeCompare(b.day!));
  }
  if (kind === "pareto") ordered.sort((a, b) => b.value! - a.value!);
  const total = kind === "pareto" ? finite.reduce((sum, row) => sum + row.value!, 0) : 0;
  let running = 0;
  const data = ordered.map((row) => {
    const start = running;
    running += row.value ?? 0;
    return { ...row, running: row.value === null ? null : running, range: row.value === null ? null : [start, running], cumulative: total ? running / total * 100 : 0 };
  });
  return { data, message };
}
/** Equal-width bins over the measured groups. The last interval includes its upper edge. */
export function histogramBins(values: number[]) {
  if (!values.length) return [];
  const min = values.reduce((a, b) => Math.min(a, b));
  const max = values.reduce((a, b) => Math.max(a, b));
  if (min === max) return [{ low: min, high: max, count: values.length }];
  const size = Math.min(20, Math.ceil(Math.sqrt(values.length)));
  const edge = (i: number) => min * (1 - i / size) + max * (i / size);
  const bins = Array.from({ length: size }, (_, i) => ({
    low: edge(i), high: edge(i + 1), count: 0,
  }));
  for (const value of values) {
    const bin = bins.find((bin) => value < bin.high) ?? bins[size - 1]!;
    bin.count++;
  }
  return bins;
}

export type ChartDatum = ReturnType<typeof chartData>["data"][number];
