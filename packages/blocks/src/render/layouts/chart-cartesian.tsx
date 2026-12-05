import { GlassLineDefs } from "./chart-glass-line.tsx";
import { useGlassPaint } from "./chart-glass.tsx";
import { useId } from "react";
import type { ChartKind } from "@egg/schema";
import { Area, Bar, ComposedChart, Line, ReferenceLine, Tooltip, XAxis, YAxis } from "recharts";
import type { ChartDatum } from "./chart-data.ts";

const accent = "var(--egg-opal-base)";
const tick = { fill: "var(--egg-chart-axis, var(--egg-ink-3))", fontSize: 11 };
const axis = { tick, tickLine: false, axisLine: false } as const;


export function CartesianChart({ data, kind, height, target, show }: {
  data: ChartDatum[]; kind: ChartKind; height: number; target?: number; show: (n: number) => string;
}) {
  const wash = useId();
  const credit = "var(--egg-tone-green)";
  const stroke = `url(#${wash}-stroke)`;
  const bead = { className: "egg-thread-bead", r: 2, fill: `url(#${wash}-pearl)`, stroke: "var(--egg-chart-panel)", strokeWidth: 1 };
  const activeBead = { ...bead, r: 3.5 };

  const paint = useGlassPaint([accent, credit, ...data.map(d => d.fill)]);
  const rows = data.map(d => ({ ...d, tone: d.fill, fill: paint.film(d.fill) }));
  const dot = { r: 4, fill: paint.bead(accent), stroke: "var(--egg-surface)" };
  const line = kind === "line";
  const running = kind === "running-total";
  const area = kind === "area";
  const step = kind === "step";
  const timeSeries = area || running || line || step;
  const horizontal = kind === "horizontal-bar";
  const pareto = kind === "pareto";
  const waterfall = kind === "waterfall";
  const points = kind === "dot" || kind === "lollipop";
  const dated = (kind === "line" || kind === "step" || kind === "area" || running) && data.length > 1 && data.every((row) => row.day);
  const lastMeasured = data.findLastIndex(row => row.value !== null);
  const stride = Math.max(1, Math.ceil(data.length / 25));
  const observation = ({ cx, cy, index }: { cx?: number; cy?: number; index: number }) => {
    const row = data[index];
    if (row?.value == null || !Number.isFinite(cx) || !Number.isFinite(cy)) return <g key={index} />;
    const end = index === lastMeasured;
    const visible = running ? end : end || (index % stride === 0 && (!step || row.value !== data[index - 1]?.value));
    return visible ? <circle key={index} {...bead} cx={cx} cy={cy} /> : <g key={index} />;
  };
  const dayLabel = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric", timeZone: "UTC" });
  const percent = (n: number) => `${Math.round(n)}%`;
  return (
    <ComposedChart responsive style={{ width: "100%", height }} data={rows} layout={horizontal ? "vertical" : "horizontal"}
      margin={{ left: 3, right: 12, top: running && target !== undefined ? 22 : 9, bottom: 2 }} barCategoryGap="25%">
      {paint.defs}
      {timeSeries && <GlassLineDefs id={wash} />}
      {(running || kind === "area") && <defs>
        <linearGradient id={wash} x1="0" y1="0" x2="0" y2="1">
          <stop stopColor="var(--egg-chart-trace)" stopOpacity=".21" />
          <stop offset="1" stopColor="var(--egg-chart-trace)" stopOpacity="0" />
        </linearGradient>
      </defs>}
      {horizontal ? <>
        <XAxis {...axis} type="number" tickFormatter={show} height={22} />
        <YAxis {...axis} type="category" dataKey="label" width={84} tickFormatter={(s: string) => s.length > 13 ? s.slice(0, 12) + "…" : s} />
      </> : <>
        {dated ? <XAxis {...axis} type="number" dataKey={(r: ChartDatum) => Date.parse(r.day!)} scale="utc"
          domain={["dataMin", "dataMax"]} tickFormatter={(n) => dayLabel.format(n)} height={22} minTickGap={28} />
          : <XAxis {...axis} dataKey="label" height={22} minTickGap={10} />}
        <YAxis {...axis} width="auto" tickCount={4} tickFormatter={show} />
      </>}
      {pareto && <YAxis {...axis} yAxisId="share" orientation="right" width="auto" ticks={[0, 50, 100]} domain={[0, 100]} tickFormatter={percent} />}
      <ReferenceLine {...(horizontal ? { x: 0 } : { y: 0 })} stroke="var(--egg-line)" />
      {running && target !== undefined && <ReferenceLine y={target} ifOverflow="extendDomain" stroke="var(--egg-ink-3)" strokeDasharray="3 6"
        label={{ value: "Budget " + show(target), position: "insideBottomRight", fill: "var(--egg-ink-2)", fontSize: 11 }} />}
      <Tooltip isAnimationActive={false} cursor={{ stroke: "var(--egg-line)", fill: "var(--egg-hover)" }}
        content={({ active, payload }) => {
          const p: ChartDatum | undefined = payload?.[0]?.payload;
          if (!active || !p || p.value === null) return null;
          return <div className="egg-chart-tip"><span>{p.label}</span><b>{show(p.value)}</b>
            {running && p.running !== null && <span>Total {show(p.running)}</span>}
            {waterfall && p.range && <span>Total {show(p.range[1]!)}</span>}
            {pareto && <span>Cumulative {percent(p.cumulative)}</span>}
          </div>;
        }} />
      {(horizontal || kind === "bar" || pareto || waterfall || kind === "lollipop") &&
        <Bar dataKey={waterfall ? "range" : "value"} fill={accent}
          shape={waterfall ? (props) => <rect x={props.x} y={Math.min(props.y, props.y + props.height)} width={props.width} height={Math.abs(props.height)}
            rx={5} fill={paint.film(props.payload.value < 0 ? credit : accent)} /> : undefined}
          maxBarSize={kind === "lollipop" ? 2 : 38} radius={6} isAnimationActive={false} />}
      {(area || running) && <Area type="monotoneX" baseValue={0} dataKey={running ? "running" : "value"} stroke={stroke}
        strokeWidth={2.25} strokeLinecap="round" strokeLinejoin="round" fill={`url(#${wash})`}
        activeDot={activeBead} dot={observation} isAnimationActive={false} />}
      {(points || kind === "line" || kind === "step" || pareto) &&
        <Line dataKey={pareto ? "cumulative" : "value"} yAxisId={pareto ? "share" : 0}
          type={kind === "step" ? "stepAfter" : line ? "monotoneX" : "linear"} stroke={timeSeries ? stroke : points ? "none" : "var(--egg-ink)"} strokeLinejoin="round" strokeLinecap="round"
          dot={timeSeries ? observation : points ? ({ cx, cy, payload }) => <circle key={payload.key} cx={cx} cy={cy} r={5.5} fill={paint.bead(payload.tone)} />
            : data.length === 1 ? dot : false} activeDot={timeSeries ? activeBead : points ? false : dot} strokeWidth={timeSeries ? 2.25 : 2} isAnimationActive={false} />}
    </ComposedChart>
  );
}
