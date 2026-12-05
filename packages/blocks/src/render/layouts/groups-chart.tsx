// All three chart surfaces share data handling, formatting and token colours.
import { CHART_LABELS, type ChartKind, type Option, formatMoney } from "@egg/schema";
import { Funnel, FunnelChart, Pie, PieChart, PolarAngleAxis, PolarGrid, PolarRadiusAxis, Radar, RadarChart, Tooltip } from "recharts";
import { GlassKey, useGlassPaint } from "./chart-glass.tsx";
import { GlassTreemap } from "./chart-treemap.tsx";
import { GlassBeads } from "./chart-beads.tsx";
import { CalendarHeatmap } from "./chart-calendar.tsx";
import { CartesianChart } from "./chart-cartesian.tsx";
import { chartData, type ChartDatum, type ChartGroup } from "./chart-data.ts";
import { DistributionChart } from "./chart-distribution.tsx";
import { CategoryFlow } from "./chart-flow.tsx";

export type { ChartGroup } from "./chart-data.ts";
export type ChartFormat = string | ((value: number) => string);
type Props = { groups: ChartGroup[]; kind: ChartKind; height: number; format?: ChartFormat; currency?: string; target?: number; options?: readonly Option[] };

function formatter(format?: ChartFormat, currency?: string): (n: number) => string {
  if (typeof format === "function") return format;
  if (format === "money" || (!format && currency)) return (n) => formatMoney(n, currency);
  if (format === "percent") return (n) => `${Math.round(n * (Math.abs(n) <= 1 ? 100 : 1))}%`;
  const number = new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 });
  const compact = new Intl.NumberFormat(undefined, { notation: "compact" });
  return (n) => (Math.abs(n) >= 100_000 ? compact : number).format(n);
}

function Plot({ data, kind, height, target, show }: { data: ChartDatum[]; kind: ChartKind; height: number; target?: number; show: (n: number) => string }) {
  const categorical = ["pie", "donut", "funnel", "radar"].includes(kind);
  const paint = useGlassPaint(categorical ? data.map(d => d.fill) : []);
  const glazed = categorical ? data.map(d => ({ ...d, fill: paint.film(d.fill) })) : data;
  const size = { width: "100%", height };
  const tip = <Tooltip isAnimationActive={false} formatter={(value) => show(Number(value))}
    contentStyle={{ color: "var(--egg-ink)", background: "var(--egg-surface)", border: 0, boxShadow: "0 4px 20px var(--egg-shadow)", borderRadius: "var(--egg-radius)", fontSize: "var(--egg-text-s)" }} />;
  switch (kind) {
    case "glass-beads": return <GlassBeads data={data} show={show} height={height} />;
    case "calendar-heatmap": return <CalendarHeatmap data={data} show={show} height={height} />;
    case "flow": return <CategoryFlow data={data} show={show} height={height} />;
    case "scatter": case "histogram": return <DistributionChart data={data} kind={kind} height={height} show={show} />;
    case "pie": case "donut": return <PieChart responsive style={size}>
      {paint.defs}<Pie data={glazed} dataKey="value" nameKey="label" innerRadius={kind === "donut" ? "58%" : 0} outerRadius="90%" cornerRadius={3} paddingAngle={1}
        stroke="var(--egg-surface)" isAnimationActive={false} />{tip}
    </PieChart>;
    case "funnel": return <FunnelChart responsive style={size}>
      {paint.defs}<Funnel data={glazed.map(({ label, value, fill }) => ({ label, value, fill }))} dataKey="value" nameKey="label" lastShapeType="rectangle" stroke="var(--egg-surface)" isAnimationActive={false} />{tip}
    </FunnelChart>;
    case "treemap": return <GlassTreemap data={data} height={height} show={show} />;
    case "radar": return <RadarChart responsive style={size} data={data} outerRadius="66%">
      {paint.defs}<PolarGrid stroke="var(--egg-line)" /><PolarAngleAxis dataKey="label" tick={{ fill: "var(--egg-chart-axis, var(--egg-ink-3))", fontSize: 11 }} />
      <PolarRadiusAxis domain={[0, "auto"]} tick={false} axisLine={false} />
      <Radar dataKey="value" stroke="var(--egg-opal-base)" fill="var(--egg-opal-cool)" fillOpacity={0.22}
        dot={({ cx, cy, payload }) => <circle key={payload.key} cx={cx} cy={cy} r={4.5} fill={paint.bead(payload.fill)} />} isAnimationActive={false} />{tip}
    </RadarChart>;
    default: return <CartesianChart data={data} kind={kind} height={height} target={target} show={show} />;
  }
}

export function GroupsChart({ groups, kind, height, format, currency, target, options }: Props) {
  const show = formatter(format, currency);
  const { data, message } = chartData(groups, kind, options);
  const keyed = kind === "pie" || kind === "donut" || kind === "funnel";
  return <div className="egg-chart" data-kind={kind} style={{ height }} role="group" aria-label={CHART_LABELS[kind] + " chart"}>
    {message ? <span className="egg-chart-empty">{message}</span> : <>
      <div key={kind} className="egg-chart-plot"><Plot data={data} kind={kind} height={height} target={target} show={show} /></div>
      {keyed && <div className="egg-chart-key">{data.map((d, i) => <div key={i} className="egg-chart-key-row">
        <GlassKey tone={d.fill} /><span className="egg-label" title={d.label}>{d.label}</span><span className="egg-num">{show(d.value!)}</span>
      </div>)}</div>}
      <table className="egg-chart-values" aria-label={CHART_LABELS[kind] + " values"}><tbody>
        {data.map((d, i) => <tr key={i}><th scope="row">{d.label}</th><td>{d.value === null ? "–" : show(d.value)}</td>
          {kind === "running-total" && <td>{d.running === null ? "–" : show(d.running)}</td>}</tr>)}
      </tbody></table>
    </>}
  </div>;
}
