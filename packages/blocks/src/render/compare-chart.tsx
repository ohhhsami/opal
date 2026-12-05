import { chartCurrency, formatMoney, isBinding } from "@egg/schema";
import { useId, useState, type CSSProperties } from "react";
import { type BlockProps, registerBlock } from "../core/registry.ts";
import { useEgg, useSurface } from "../core/runtime.ts";
import { resolve } from "../core/surface-model.ts";
import { groupFill, type ChartGroup } from "./layouts/chart-data.ts";

type Series = { label: string; groups: ChartGroup[]; currency?: string; additive: boolean };

export function compareGroups(current: Series, previous: Series) {
  const now = new Map(current.groups.map((r) => [r.key, r]));
  const then = new Map(previous.groups.map((r) => [r.key, r]));
  return [...new Set([...now.keys(), ...then.keys()])].map((key) => {
    const a = now.get(key), b = then.get(key);
    const today = a ? a.value : current.additive ? 0 : null;
    const before = b ? b.value : previous.additive ? 0 : null;
    return { key, fill: groupFill(key, a?.tone ?? b?.tone), label: (a ?? b)?.label || "–", today, before, change: today !== null && before !== null ? today - before : null };
  }).sort((a, b) => (b.change ?? -Infinity) - (a.change ?? -Infinity));
}

function CompareChart({ c }: BlockProps<{ data: unknown; previous: unknown; label: string; currentLabel: string; previousLabel: string }>) {
  const s = useSurface();
  const rt = useEgg();
  const series = (binding: unknown, label: string): Series => {
    const query = isBinding(binding) ? s.page?.data[binding["@path"].split("/")[2] ?? ""] : undefined;
    const collection = query && rt.definition.collections[query.collection];
    const options = collection?.fields.find(f => f.id === query?.group)?.options;
    const tones = new Map(options?.map(o => [o.id, o.tone]));
    const groups = (resolve<ChartGroup[]>(binding, s.model) ?? []).map(g => ({ ...g, tone: g.tone ?? tones.get(g.key ?? "") }));
    return { label, groups, currency: chartCurrency(query, collection),
      additive: query?.aggregate?.fn === "sum" || query?.aggregate?.fn === "count" };
  };
  const current = series(c.data, c.currentLabel), previous = series(c.previous, c.previousLabel);
  return <PeriodComparison label={c.label} current={current} previous={previous} />;
}

export function PeriodComparison({ label, current, previous }: { label: string; current: Series; previous: Series }) {
  const detailId = useId();
  const [inspected, inspect] = useState<{ key: string | null } | null>(null);
  const [page, setPage] = useState(0);
  const rows = compareGroups(current, previous);
  const pages = Math.ceil(rows.length / 5);
  const index = Math.min(page, Math.max(0, pages - 1));
  const show = (n: number) => current.currency ? formatMoney(n, current.currency) : n.toLocaleString(undefined, { maximumFractionDigits: 2 });
  const visible = rows.slice(index * 5, index * 5 + 5);
  const selected = inspected && visible.find((row) => row.key === inspected.key);
  const detail = (r: typeof rows[number]) => `${previous.label} ${r.before === null ? "–" : show(r.before)} · ${current.label} ${r.today === null ? "–" : show(r.today)}`;
  const min = rows.reduce((n, r) => Math.min(n, r.today ?? 0, r.before ?? 0), 0);
  const max = rows.reduce((n, r) => Math.max(n, r.today ?? 0, r.before ?? 0), 0);
  const pos = (n: number) => 2 + (n - min) / (max - min || 1) * 96;
  return <div className="egg-compare">
    <div className="egg-compare-head"><strong>{label}</strong>
      {pages > 1 && <div><button type="button" className="egg-icon-button" aria-label="Previous groups" disabled={!index} onClick={() => setPage(index - 1)}>‹</button>
        <button type="button" className="egg-icon-button" aria-label="Next groups" disabled={index + 1 >= pages} onClick={() => setPage(index + 1)}>›</button></div>}
    </div>
    {current.currency !== previous.currency ? <span>Choose matching currencies</span> : rows.length === 0 ? <span>No values</span> : <>
      <div className="egg-compare-legend"><span>{previous.label}</span><span>{current.label}</span></div>
      {visible.map((r) => {
        const a = r.before !== null ? pos(r.before) : null, b = r.today !== null ? pos(r.today) : null;
        return <button type="button" className="egg-compare-row" style={{ "--bead-tone": r.fill } as CSSProperties} key={JSON.stringify(r.key)} aria-label={r.label + " · " + detail(r)}
          onFocus={() => inspect({ key: r.key })} onBlur={() => inspect(null)} onPointerEnter={() => inspect({ key: r.key })}
          onPointerLeave={() => inspect(null)} onClick={() => inspect({ key: r.key })} aria-describedby={selected === r ? detailId : undefined}>
          <span>{r.label}</span><span className="egg-compare-track">
            {a !== null && b !== null && <i style={{ left: Math.min(a, b) + "%", width: Math.abs(a - b) + "%" }} />}
            {a !== null && <b style={{ left: a + "%" }} />}{b !== null && <b data-current style={{ left: b + "%" }} />}
          </span><strong className="egg-num">{r.change === null ? "–" : (r.change > 0 ? "+" : "") + show(r.change)}</strong>
        </button>;
      })}
      <small id={detailId} className="egg-compare-detail">{selected ? detail(selected) : null}</small>
    </>}
  </div>;
}
registerBlock("CompareChart", CompareChart);
