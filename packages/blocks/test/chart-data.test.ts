import { describe, expect, it } from "vitest";
import { chartData, histogramBins } from "../src/render/layouts/chart-data.ts";

const groups = (values: (number | null)[]) => values.map((value, i) => ({ key: String(i), label: String(i), value }));

describe("grouped charts", () => {
  it("uses signed changes and preserves missing observations", () => {
    expect(chartData(groups([3, null, -5, 2]), "waterfall").data.map((row) => row.range))
      .toEqual([[0, 3], null, [3, -2], [-2, 0]]);
  });

  it("ranks Pareto contributions without reordering the original series", () => {
    const original = groups([2, null, 6, 0]);
    expect(chartData(original, "pareto").data.map((row) => [row.value, row.cumulative])).toEqual([[6, 75], [2, 100], [0, 100]]);
    expect(chartData(original, "line").data.map((row) => row.value)).toEqual([2, null, 6, 0]);
  });

  it("requires a meaningful scale for proportional and scatter charts", () => {
    for (const kind of ["pie", "donut", "treemap", "pareto", "funnel", "radar"] as const) {
      expect(chartData(groups([1, -1]), kind).message).toBeTruthy();
      expect(chartData(groups([0, 0]), kind).message).toBeTruthy();
    }
    expect(chartData(groups([1, 2]), "radar").message).toBeTruthy();
    expect(chartData([{ key: "blue", label: "Blue", value: 7 }], "scatter").message).toBeTruthy();
    expect(chartData(groups([1, null, -3]), "scatter").data.map((row) => row.x)).toEqual([0, 2]);
  });

  it("counts every measured group once, including bin boundaries and a constant series", () => {
    expect(histogramBins([-2, 0, 0, 2])).toEqual([{ low: -2, high: 0, count: 1 }, { low: 0, high: 2, count: 3 }]);
    expect(histogramBins([0, 0])).toEqual([{ low: 0, high: 0, count: 2 }]);
    expect(histogramBins([])).toEqual([]);
  });
});

it("orders expense dates, keeps refunds signed and distinguishes missing measurements from zero", () => {
  const days = ["2026-11-04", "2026-11-01", "2026-11-02"];
  const entries = groups([-20, 125, 0]).map((r, i) => ({ ...r, key: days[i]! }));
  expect(chartData(entries, "running-total").data.map((r) => r.running)).toEqual([125, 125, 105]);
  expect(chartData(entries, "calendar-heatmap").message).toBe("");
  expect(chartData([{ ...entries[0]!, key: "2026-02-31" }], "calendar-heatmap").message).toBeTruthy();
  expect(chartData(entries, "flow").message).toBeTruthy();
});

it("offers the same chart kinds to saved views, cards and page authors", async () => {
  const { CardContent, CHART_KINDS, View, chartCurrency } = await import("@egg/schema");
  const { blockOf } = await import("../src/defs/index.ts");
  for (const kind of CHART_KINDS) {
    const chart = { kind, groupBy: "f_day", fn: "sum", measure: "f_cost", target: 90 };
    expect(View.parse({ id: "v_spend", collection: "c_expenses", layouts: { chart } }).layouts.chart).toEqual(chart);
    expect(CardContent.parse({ chart: kind, target: 90 }).chart).toBe(kind);
    expect(blockOf("Chart")!.schema.safeParse({ id: "chart", component: "Chart", kind, data: { "@path": "/data/daily" }, target: 90 }).success).toBe(true);
  }
  const collection = { id: "c_expenses", name: "Spending", title: "f_cost", fields: [{ id: "f_cost", name: "Amount", type: "money" as const, currency: "SGD" }] };
  expect(chartCurrency({ collection: collection.id, aggregate: { fn: "sum", field: "f_cost" } }, collection)).toBe("SGD");
  expect(chartCurrency({ collection: collection.id, aggregate: { fn: "count", field: "f_cost" } }, collection)).toBeUndefined();
});

it("uses the orb palette for unassigned categories and honours assigned option colours", () => {
  const input = groups([4, 6]);
  const { data } = chartData(input, "flow", [{ id: "o_red", name: "Priority", tone: "red" }]);
  expect(data.every((r) => r.fill.includes("--egg-opal-"))).toBe(true);
  expect(data[0]!.fill).not.toBe(data[1]!.fill);
  const assigned = [{ ...input[0]!, key: "o_red" }];
  expect(chartData(assigned, "pie", [{ id: "o_red", name: "Priority", tone: "red" }]).data[0]!.fill).toBe("var(--egg-tone-red)");
});

it("keeps category colours when ranks, labels and chart types change", () => {
  const input = [{ key: "a", label: "A", value: 2 }, { key: "b", label: "B", value: 4, tone: "amber" }];
  const expected = new Map(chartData(input, "glass-beads").data.map(r => [r.key, r.fill]));
  for (const kind of ["bar", "horizontal-bar", "dot", "lollipop", "pie", "donut", "pareto", "flow", "treemap", "radar"] as const) {
    for (const g of [...input].reverse()) {
      expect(chartData([{ ...g, label: "Renamed", value: 10 }], kind).data[0]!.fill).toBe(expected.get(g.key));
    }
  }
});
