// Summary blocks: figures the user checks often. They bind to named queries, never to inlined data.
import { formatMoney } from "@egg/schema";
import { EditText } from "../core/edit-text.tsx";
import { type BlockProps, registerBlock } from "../core/registry.ts";
import { useEgg, useSurface } from "../core/runtime.ts";
import { resolve } from "../core/surface-model.ts";

type Group = { key: string | null; label: string; value: number | null };

export function formatNumber(n: number | null | undefined, format = "number", currency = "USD"): string {
  if (n === null || n === undefined || Number.isNaN(n)) return "–";
  if (format === "money") return formatMoney(n, currency);
  if (format === "percent") return `${Math.round(n * (Math.abs(n) <= 1 ? 100 : 1))}%`;
  if (format === "duration") return n >= 60 ? `${Math.floor(n / 60)}h ${Math.round(n % 60)}m` : `${Math.round(n)}m`;
  return new Intl.NumberFormat(undefined, { maximumFractionDigits: n % 1 ? 1 : 0, notation: Math.abs(n) >= 100000 ? "compact" : "standard" }).format(n);
}

/** The currency of the field a bound query measures, so money reads as money. */
function useCurrency(binding: unknown): string {
  const s = useSurface();
  const rt = useEgg();
  const name = (binding as { "@path"?: string } | undefined)?.["@path"]?.split("/")[2];
  const q = name ? s.page?.data[name] : undefined;
  const field = q?.aggregate?.field ? rt.definition.collections[q.collection]?.fields.find((f) => f.id === q.aggregate!.field) : undefined;
  return field?.currency ?? "USD";
}

const Label = ({ c }: { c: { id: string; label: string } }) => { const s = useSurface(); return <EditText className="egg-label" value={c.label} onCommit={(label) => s.patch(c.id, { label }, "Rename a label")} disabled={!s.editable} />; };

function Stat({ c }: BlockProps<{ label: string; value: unknown; format?: string; trend?: unknown }>) {
  const s = useSurface();
  const value = resolve<number>(c.value, s.model);
  const trend = resolve<number>(c.trend, s.model);
  const currency = useCurrency(c.value);
  return (
    <div className="egg-stat">
      <div className="egg-stat-value egg-num">{formatNumber(value, c.format, currency)}{typeof trend === "number" && trend !== 0 && <span className="egg-trend" data-up={trend > 0 || undefined}>{trend > 0 ? "+" : ""}{formatNumber(trend, c.format, currency)}</span>}</div>
      <Label c={c} />
    </div>
  );
}

function Meter({ c }: BlockProps<{ label: string; value: unknown; max: number; format?: string }>) {
  const s = useSurface();
  const value = resolve<number>(c.value, s.model) ?? 0;
  return (
    <div className="egg-stat">
      <div className="egg-stat-value egg-num">{formatNumber(value, c.format)}<span className="egg-ink-3"> / {formatNumber(c.max, c.format)}</span></div>
      <div className="egg-meter"><span style={{ width: `${Math.max(0, Math.min(100, c.max ? (value / c.max) * 100 : 0))}%` }} /></div>
      <Label c={c} />
    </div>
  );
}

function Trend({ c }: BlockProps<{ label: string; value: unknown; previous: unknown; format?: string }>) {
  const s = useSurface();
  const value = resolve<number>(c.value, s.model);
  const previous = resolve<number>(c.previous, s.model);
  const change = typeof value === "number" && typeof previous === "number" && previous !== 0 ? (value - previous) / Math.abs(previous) : null;
  return (
    <div className="egg-stat">
      <div className="egg-stat-value egg-num">{formatNumber(value, c.format)}{change !== null && <span className="egg-trend" data-up={change > 0 || undefined}>{change > 0 ? "+" : ""}{Math.round(change * 100)}%</span>}</div>
      <Label c={c} />
    </div>
  );
}

function Sparkline({ c }: BlockProps<{ label: string; data: unknown }>) {
  const s = useSurface();
  const groups = (resolve<Group[]>(c.data, s.model) ?? []).filter((g) => g.key !== null);
  const values = groups.map((g) => g.value ?? 0);
  const max = Math.max(1, ...values), min = Math.min(0, ...values);
  const points = values.map((v, i) => `${(i / Math.max(1, values.length - 1)) * 100},${28 - ((v - min) / (max - min || 1)) * 26}`).join(" ");
  return (
    <div className="egg-stat">
      <svg className="egg-spark" viewBox="0 0 100 30" preserveAspectRatio="none" aria-hidden><polyline points={points} fill="none" vectorEffect="non-scaling-stroke" /></svg>
      <Label c={c} />
    </div>
  );
}

function Leaderboard({ c }: BlockProps<{ label: string; data: unknown; limit?: number; format?: string }>) {
  const s = useSurface();
  const groups = [...(resolve<Group[]>(c.data, s.model) ?? [])].filter((g) => g.key !== null).sort((a, b) => (b.value ?? 0) - (a.value ?? 0)).slice(0, c.limit ?? 5);
  const max = Math.max(1, ...groups.map((g) => g.value ?? 0));
  return (
    <div className="egg-leaderboard">
      <Label c={c} />
      {groups.map((g) => (
        <div className="egg-leader" key={g.key}>
          <span className="egg-leader-name">{g.label}</span>
          <span className="egg-leader-bar"><span style={{ width: `${((g.value ?? 0) / max) * 100}%` }} /></span>
          <span className="egg-num">{formatNumber(g.value, c.format)}</span>
        </div>
      ))}
    </div>
  );
}

registerBlock("Stat", Stat);
registerBlock("StatRow", ({ c }: BlockProps<{ children: string[] }>) => { const s = useSurface(); return <div className="egg-stat-row">{c.children.map((id) => s.render(id))}</div>; });
registerBlock("Meter", Meter);
registerBlock("Trend", Trend);
registerBlock("Sparkline", Sparkline);
registerBlock("Leaderboard", Leaderboard);
