import { useGlassPaint } from "./chart-glass.tsx";
import { Bar, BarChart, Scatter, ScatterChart, Tooltip, XAxis, YAxis } from "recharts";
import { histogramBins, type ChartDatum } from "./chart-data.ts";

const axis = { tick: { fill: "var(--egg-chart-axis, var(--egg-ink-3))", fontSize: 11 }, tickLine: false, axisLine: false } as const;

export function DistributionChart({ data, kind, height, show }: {
  data: ChartDatum[]; kind: "scatter" | "histogram"; height: number; show: (n: number) => string;
}) {
  const tone = "var(--egg-chart-trace)";
  const paint = useGlassPaint([tone]);
  const size = { width: "100%", height };
  if (kind === "scatter") return <ScatterChart responsive style={size} margin={{ top: 8, right: 12 }}>
    {paint.defs}<XAxis {...axis} type="number" dataKey="x" domain={["dataMin", "dataMax"]} height={24} />
    <YAxis {...axis} type="number" dataKey="value" width="auto" tickCount={4} tickFormatter={show} />
    <Tooltip cursor={{ strokeDasharray: "3 3" }} content={({ active, payload }) => {
      const p: ChartDatum | undefined = payload?.[0]?.payload;
      return active && p && p.value !== null ? <div className="egg-chart-tip">{p.label}<b>{show(p.value)}</b></div> : null;
    }} />
    <Scatter data={data.map((d) => ({ ...d, fill: paint.bead(tone) }))} fill={paint.bead(tone)} isAnimationActive={false} />
  </ScatterChart>;

  const bins = histogramBins(data.flatMap((row) => row.value === null ? [] : [row.value]));
  return <BarChart responsive style={size} data={bins} barCategoryGap={2} margin={{ top: 8, right: 12 }}>
    {paint.defs}<XAxis {...axis} dataKey="low" tickFormatter={show} height={24} minTickGap={10} />
    <YAxis {...axis} width="auto" allowDecimals={false} tickCount={4} />
    <Tooltip content={({ active, payload }) => {
      const bin: typeof bins[number] | undefined = payload?.[0]?.payload;
      return active && bin ? <div className="egg-chart-tip">{show(bin.low)}{bin.high !== bin.low && " – " + show(bin.high)}
        <b>{bin.count} {bin.count === 1 ? "group" : "groups"}</b></div> : null;
    }} />
    <Bar radius={[6, 6, 0, 0]} dataKey="count" fill={paint.film(tone)} isAnimationActive={false} />
  </BarChart>;
}
