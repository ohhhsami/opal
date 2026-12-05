import { useGlassPaint } from "./chart-glass.tsx";
import type { ChartDatum } from "./chart-data.ts";

/** A single total fans into its largest contributors. Ribbon thickness is proportional at both ends. */
export function CategoryFlow({ data, height, show }: { data: ChartDatum[]; height: number; show: (n: number) => string }) {
  const ranked = data.filter((d) => d.value! > 0).sort((a, b) => b.value! - a.value!);
  const limit = Math.max(2, Math.min(6, Math.floor(height / 28)));
  const parts = ranked.slice(0, limit);
  if (ranked.length > limit) parts[limit - 1] = { ...parts[limit - 1]!, label: "Remaining groups", fill: "var(--egg-ink-3)",
    value: ranked.slice(limit - 1).reduce((sum, r) => sum + r.value!, 0) };
  const paint = useGlassPaint(parts.map(r => r.fill));
  const total = parts.reduce((sum, r) => sum + r.value!, 0);
  const band = height / parts.length;
  const scale = Math.max(1, band * 0.65) / Math.max(...parts.map((part) => part.value!));
  let top = (height - total * scale) / 2;
  return <div className="egg-flow" style={{ height }}>
    <div className="egg-flow-total"><strong className="egg-num">{show(total)}</strong><small>Total</small></div>
    <svg viewBox={`0 0 160 ${height}`} preserveAspectRatio="none" aria-hidden>
      {paint.defs}{parts.map((r, i) => {
        const h = r.value! * scale;
        const start = top;
        const end = (i + 0.5) * band - h / 2;
        top += h;
        const radius = Math.min(4, h / 2);
        return <path key={i} fill={paint.film(r.fill)} d={`M0 ${start} C80 ${start} 80 ${end} ${160-radius} ${end}
          q${radius} 0 ${radius} ${radius} v${h-2*radius} q0 ${radius} ${-radius} ${radius}
          C80 ${end+h} 80 ${start+h} 0 ${start+h}Z`} />;
      })}
    </svg>
    <div className="egg-flow-key">{parts.map((r, i) => <div key={i} title={r.label + " · " + show(r.value!)}>
      <span>{r.label}</span><b className="egg-num">{show(r.value!)}</b>
    </div>)}</div>
  </div>;
}
