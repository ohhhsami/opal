import { useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { ChartDatum } from "./chart-data.ts";
import { useGlassMaterial } from "./glass-material.ts";
import { treemapCells } from "./treemap-cells.ts";

export function GlassTreemap({ data, height, show }: { data: ChartDatum[]; height: number; show: (n: number) => string }) {
  const maps = useGlassMaterial();
  const id = useId();
  const field = useRef<HTMLDivElement>(null);
  const [width, resize] = useState(0);
  const [picked, pick] = useState<ChartDatum["key"] | undefined>();
  useLayoutEffect(() => {
    const observer = new ResizeObserver(([entry]) => resize(entry!.contentRect.width));
    observer.observe(field.current!);
    return () => observer.disconnect();
  }, []);
  const rows = useMemo(() => data.filter(r => r.value! > 0).sort((a, b) => b.value! - a.value!), [data]);
  const tall = Math.max(1, height - 25);
  const cells = useMemo(() => treemapCells(rows.map(r => r.value!), width, tall), [rows, width, tall]);
  const total = rows.reduce((sum, r) => sum + r.value!, 0);
  const selected = rows.find(r => r.key === picked);
  const percent = (n: number) => (n / total).toLocaleString(undefined, { style: "percent", maximumFractionDigits: 1 });
  return <div className="egg-glass-tree" style={{ height }} ref={field}>
    <div className="egg-tree-inspect" aria-live="polite"><span>{selected?.label ?? "Total"}</span>
      <b>{show(selected?.value ?? total)}</b>{selected && <span>{percent(selected.value!)}</span>}
    </div>
    <svg width="100%" height={tall} className="egg-tree-facets">
      <defs>{maps && <pattern id={id} width={width || 1} height={tall} patternUnits="userSpaceOnUse">
        <image width={width} height={tall} href={maps.plate} preserveAspectRatio="none" />
      </pattern>}</defs>
      {cells.map(({index, points}) => {
        const r = rows[index]!;
        const polygon = points.map(p => p.x + "," + p.y).join(" ");
        const ys = points.map(p => p.y);
        const midY = ys.reduce((a,b) => a+b,0) / ys.length;
        const edges = points.flatMap((p,i) => {
          const q = points[(i+1) % points.length]!;
          return (p.y > midY) !== (q.y > midY) ? [p.x + (q.x-p.x)*(midY-p.y)/(q.y-p.y)] : [];
        });
        const left = Math.min(...edges), right = Math.max(...edges);
        const midX = (left + right) / 2;
        const roomy = Math.max(...ys) - Math.min(...ys) > 44 && right-left > 62;
        const label = r.label + " · " + show(r.value!) + " · " + percent(r.value!);
        const select = () => pick(picked === r.key ? undefined : r.key);
        return <g className="egg-tree-cell" key={r.key} role="button" tabIndex={0} aria-label={label} aria-pressed={selected === r}
          onClick={select} onKeyDown={e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); select(); } }}>
          <title>{label}</title>
          <clipPath id={id + "-" + index}><polygon points={polygon} /></clipPath>
          <polygon points={polygon} fill={`color-mix(in oklab, ${r.fill} var(--egg-glass-tile-tint), var(--egg-glass-tile-ground))`} />
          {maps && <polygon className="egg-tree-reflection" points={polygon} fill={`url(#${id})`} />}
          <polygon className="egg-tree-seam" points={polygon} fill="none" />
          {right-left > 38 && Math.max(...ys)-Math.min(...ys)>17 && <g textAnchor="middle" clipPath={`url(#${id}-${index})`}>
            <text className="egg-facet-label" x={midX} y={midY+(roomy?-5:4)}>{r.label}</text>
            {roomy && <text className="egg-facet-share" x={midX} y={midY+18}>{percent(r.value!)}</text>}
          </g>}
        </g>;
      })}
    </svg>
  </div>;
}
