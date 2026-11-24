// A bar, line or pie chart of grouped values, drawn with Recharts. Colours are read from the tokens at
// runtime: one accent for bars and lines, the data tones for pie slices. Minimal axes, no legend box, no grid.
import { formatMoney } from "@egg/schema";
import { useLayoutEffect, useRef, useState } from "react";
import { Bar, BarChart, Line, LineChart, Pie, PieChart, Tooltip, XAxis, YAxis } from "recharts";

export type ChartGroup = { key: string | null; label: string; value: number | null; tone?: string };
export type ChartFormat = string | ((value: number) => string);
type Props = { groups: ChartGroup[]; kind: "bar" | "line" | "pie"; height: number; format?: ChartFormat };

const TONES = ["blue", "green", "amber", "violet", "red", "neutral"];
const ROLES = ["accent", "ink", "ink-3", "line", "hover", "surface", ...TONES.map((t) => `tone-${t}`)];
type Colours = Record<string, string>;

/** Token colours as the browser resolves them here, read again when the theme attributes change. */
function useColours(ref: React.RefObject<HTMLElement | null>): Colours {
  const [colours, setColours] = useState<Colours>({});
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const read = () => {
      const probe = el.appendChild(document.createElement("span"));
      const next: Colours = {};
      for (const role of ROLES) {
        probe.style.color = `var(--egg-${role})`;
        next[role] = getComputedStyle(probe).color;
      }
      probe.remove();
      setColours((prev) => (ROLES.every((r) => prev[r] === next[r]) ? prev : next));
    };
    read();
    const mo = new MutationObserver(read);
    mo.observe(document.documentElement, { attributes: true, subtree: true, attributeFilter: ["data-egg-mode", "data-egg-accent"] });
    return () => mo.disconnect();
  }, []);
  return colours;
}

function formatter(format: ChartFormat | undefined): (n: number) => string {
  if (typeof format === "function") return format;
  if (format === "money") return (n) => formatMoney(n);
  if (format === "percent") return (n) => `${Math.round(n * (Math.abs(n) <= 1 ? 100 : 1))}%`;
  return (n) => new Intl.NumberFormat(undefined, { maximumFractionDigits: n % 1 ? 1 : 0, notation: Math.abs(n) >= 100_000 ? "compact" : "standard" }).format(n);
}

const EASE = { animationDuration: 180, animationEasing: "ease-out" } as const;
const MARGIN = { top: 8, right: 8, bottom: 0, left: 0 };

export function GroupsChart({ groups, kind, height, format }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const c = useColours(ref);
  const show = formatter(format);
  const data = groups.map((g) => ({ id: g.key ?? "", label: g.label || "–", value: g.value ?? 0 }));
  // Only a pie colours by group. Bars and lines keep the one accent.
  const slices = data.map((d, i) => ({ ...d, fill: c[`tone-${groups[i]!.tone ?? TONES[i % TONES.length]}`] }));
  const round = Math.min(height, 240);
  const ready = !!c.accent && data.length > 0 && height > 0;
  const tick = { fill: c["ink-3"], fontSize: 11 };
  const axes = (
    <>
      <XAxis dataKey="label" tickLine={false} axisLine={{ stroke: c.line }} tick={tick} height={22} minTickGap={8} interval="preserveStartEnd" />
      <YAxis tickLine={false} axisLine={false} tick={tick} width="auto" tickCount={4} tickFormatter={(v: number) => show(v)} />
      <Tooltip isAnimationActive={false} cursor={kind === "bar" ? { fill: c.hover, stroke: "none" } : { stroke: c.line }}
        content={({ active, payload }) => {
          const p = active ? (payload?.[0]?.payload as { label: string; value: number } | undefined) : undefined;
          return p ? <div className="egg-chart-tip"><span className="egg-label">{p.label}</span><span className="egg-num">{show(p.value)}</span></div> : null;
        }} />
    </>
  );
  const fit = { width: "100%", height };

  return (
    <div className="egg-chart" ref={ref} data-kind={kind} style={{ height }}>
      {ready && kind === "bar" && (
        <BarChart data={data} responsive style={fit} margin={MARGIN} barCategoryGap="28%">
          <defs>
            <linearGradient id="egg-bar" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor={c.accent} stopOpacity={1} />
              <stop offset="1" stopColor={c.accent} stopOpacity={0.42} />
            </linearGradient>
          </defs>
          {axes}
          <Bar dataKey="value" fill="url(#egg-bar)" radius={[9, 9, 3, 3]} maxBarSize={38} {...EASE} />
        </BarChart>
      )}
      {ready && kind === "line" && (
        <LineChart data={data} responsive style={fit} margin={MARGIN}>
          {axes}
          <Line dataKey="value" type="monotone" stroke={c.accent} strokeWidth={2} dot={false} activeDot={{ r: 3, fill: c.accent, stroke: c.surface }} {...EASE} />
        </LineChart>
      )}
      {ready && kind === "pie" && (
        <>
          <PieChart width={round} height={round} margin={{ top: 4, right: 4, bottom: 4, left: 4 }}>
            <Pie data={slices} dataKey="value" nameKey="label" innerRadius="58%" outerRadius="100%" paddingAngle={1} stroke="none" {...EASE} />
          </PieChart>
          <div className="egg-chart-key">
            {slices.map((d) => <div key={d.id} className="egg-chart-key-row"><span className="egg-chart-dot" style={{ background: d.fill }} /><span className="egg-label">{d.label}</span><span className="egg-num">{show(d.value)}</span></div>)}
          </div>
        </>
      )}
    </div>
  );
}
