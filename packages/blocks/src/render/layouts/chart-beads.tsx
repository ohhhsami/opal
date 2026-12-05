import { useState } from "react";
import type { ChartDatum } from "./chart-data.ts";

import { GlassKey } from "./chart-glass.tsx";

const perPage = 5;
type Circle = { x: number; y: number; r: number };

// Fit up to five tangent circles. Reuse the first page's seats so all pages share an area scale.
function seats(radii: number[]) {
  const circles: Circle[] = [];
  const bounds = (items: Circle[]) => ({
    left: Math.min(...items.map(c => c.x - c.r)), right: Math.max(...items.map(c => c.x + c.r)),
    top: Math.min(...items.map(c => c.y - c.r)), bottom: Math.max(...items.map(c => c.y + c.r)),
  });
  for (const r of radii) {
    if (!circles.length) { circles.push({ x: 0, y: 0, r }); continue; }
    let best: Circle | undefined;
    let score = Infinity;
    for (const anchor of circles) {
      for (let angle = -30; angle < 330; angle += 10) {
        const t = angle * Math.PI / 180;
        const distance = anchor.r + r + 5;
        const c = { x: anchor.x + distance * Math.cos(t), y: anchor.y + distance * Math.sin(t), r };
        if (circles.some(o => Math.hypot(o.x - c.x, o.y - c.y) < o.r + r + 4.9)) continue;
        const b = bounds([...circles, c]);
        const cost = Math.max((b.right - b.left) / 1.62, b.bottom - b.top)
          + .025 * Math.hypot(c.x, c.y) + .014 * Math.abs(c.y + c.x * .24) - .006 * c.x;
        if (cost < score) { best = c; score = cost; }
      }
    }
    if (best) circles.push(best);
  }
  return { circles, box: bounds(circles) };
}

export function GlassBeads({ data, height, show }: { data: ChartDatum[]; height: number; show: (n: number) => string }) {
  const [page, setPage] = useState(0);
  const [choice, choose] = useState<string | null | undefined>(undefined);
  const ranked = [...data].sort((a, b) => b.value! - a.value!);
  const pages = Math.ceil(ranked.length / perPage);
  const current = Math.min(page, pages - 1);
  const visible = ranked.slice(current * perPage, (current + 1) * perPage);
  const max = ranked[0]!.value!;
  const radius = (n: number) => 50 * Math.sqrt(n / max);
  const { circles, box } = seats(ranked.slice(0, perPage).map(r => radius(r.value!)));
  const total = ranked.reduce((sum, r) => sum + r.value!, 0);
  const picked = visible.find(r => r.key === choice);
  const share = new Intl.NumberFormat(undefined, { style: "percent", maximumFractionDigits: 1 });
  const percent = (n: number) => share.format(n / total);
  const label = (r: ChartDatum) => r.label + " · " + show(r.value!) + " · " + percent(r.value!);
  const pad = 8;
  const width = box.right - box.left + pad * 2, tall = box.bottom - box.top + pad * 2;
  return <div className="egg-glass-chart" style={{ height }}>
    <div className="egg-bead-field">
      <svg viewBox={`0 0 ${width} ${tall}`} aria-hidden="true" className="egg-bead-svg">
        {visible.map((r, i) => {
          const rad = radius(r.value!);
          const x = circles[i]!.x - box.left + pad, y = circles[i]!.y - box.top + pad;
          return <g key={JSON.stringify(r.key)}>
            <ellipse className="egg-bead-shadow" cx={x + rad * .12} cy={y + rad * .96} rx={rad * .78} ry={rad * .105} />
            {picked?.key === r.key && <circle cx={x} cy={y} r={rad + 2} fill="none" stroke={r.fill} strokeWidth=".85" />}
          </g>;
        })}
        {visible.map((r, i) => {
          const seat = circles[i]!;
          const size = radius(r.value!) * 2;
          return <foreignObject key={JSON.stringify(r.key)} x={seat.x - box.left + pad - size / 2} y={seat.y - box.top + pad - size / 2}
            width={size} height={size} onClick={() => choose(picked?.key === r.key ? undefined : r.key)} className="egg-bead-hit" data-picked={picked?.key === r.key || undefined}>
            <GlassKey tone={r.fill} />
          </foreignObject>;
        })}
      </svg>
    </div>
    <div className="egg-bead-details">
      <div className="egg-bead-summary"><small>{picked ? picked.label : "Total"}</small>
        <strong aria-live="polite">{show(picked ? picked.value! : total)}</strong>
        {picked && <span>{percent(picked.value!)} of total</span>}
      </div>
      <div className="egg-bead-list">{visible.map(r => <button key={JSON.stringify(r.key)} type="button"
        aria-label={label(r)} aria-pressed={picked?.key === r.key} title={label(r)}
        onClick={() => choose(picked?.key === r.key ? undefined : r.key)}>
        <GlassKey tone={r.fill} /><span>{r.label}</span><b>{show(r.value!)}</b>
      </button>)}</div>
      {pages > 1 && <div className="egg-bead-pages">
        <button type="button" className="egg-icon-button" aria-label="Previous categories" disabled={current === 0} onClick={() => {setPage(current - 1); choose(undefined);}}>‹</button>
        <span>{current + 1} / {pages}</span>
        <button type="button" className="egg-icon-button" aria-label="Next categories" disabled={current + 1 === pages} onClick={() => {setPage(current + 1); choose(undefined);}}>›</button>
      </div>}
    </div>
  </div>;
}
