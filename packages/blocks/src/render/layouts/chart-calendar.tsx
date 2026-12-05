import { useState } from "react";
import { useGlassMaterial } from "./glass-material.ts";
import { GlassKey } from "./chart-glass.tsx";
import type { ChartDatum } from "./chart-data.ts";

export function CalendarHeatmap({ data, show, height }: { data: ChartDatum[]; show: (n: number) => string; height: number }) {
  const maps = useGlassMaterial();
  const months = [...new Set(data.flatMap((r) => r.day ? [r.day.slice(0, 7)] : []))].sort();
  const [picked, pick] = useState("");
  const [over, setOver] = useState<string | null>(null);
  const month = months.includes(picked) ? picked : months.at(-1)!;
  const index = months.indexOf(month);
  const [year, m] = month.split("-").map(Number);
  const first = new Date(year!, m! - 1, 1);
  const offset = (first.getDay() + 6) % 7;
  const length = new Date(year!, m!, 0).getDate();
  const days = new Map(data.map((r) => [r.day, r.value]));
  const max = data.reduce((max, r) => Math.max(max, Math.abs(r.value ?? 0)), 0);
  const undated = data.find((r) => r.key === null)?.value;
  const selected = over?.startsWith(month) ? days.get(over) : null;
  return <div className="egg-heatmap" style={{ height }}>
    <div className="egg-heat-head">
      <strong>{first.toLocaleDateString(undefined, { month: "long", year: "numeric" })}</strong>
      {undated != null && !over?.startsWith(month) && <span>Undated · {show(undated)}</span>}
      {over?.startsWith(month) && <span>{over.slice(-2)} · {selected == null ? "No entry" : show(selected)}</span>}
      {months.length > 1 && <div>
        <button type="button" className="egg-icon-button" aria-label="Previous month" disabled={index === 0} onClick={() => pick(months[index - 1]!)}>‹</button>
        <button type="button" className="egg-icon-button" aria-label="Next month" disabled={index === months.length - 1} onClick={() => pick(months[index + 1]!)}>›</button>
      </div>}
    </div>
    <div className="egg-heat-days" onPointerLeave={() => setOver(null)}>
      {["M", "T", "W", "T", "F", "S", "S"].map((s, i) => <small key={i}>{s}</small>)}
      {Array.from({ length }, (_, i) => {
        const day = month + "-" + String(i + 1).padStart(2, "0");
        const value = days.get(day);
        const label = day + " · " + (value == null ? "No entry" : show(value));
        const level = value == null ? undefined : max ? Math.ceil(5 * Math.abs(value) / max) : 0;
        return <button key={day} type="button" aria-label={label} title={label} data-level={level} data-credit={value != null && value < 0 || undefined}
          onFocus={() => setOver(day)} onBlur={() => setOver(null)} onPointerEnter={() => setOver(day)} onClick={() => setOver(day)}
          style={{ gridColumnStart: i === 0 ? offset + 1 : undefined }}>
          <span className="egg-heat-date">{level !== undefined && <GlassKey texture={maps?.sphere} tone="color-mix(in oklab, var(--day-ink, var(--egg-glass-day-peak)) var(--day-fill), var(--egg-glass-day-ground))" />}<b>{i + 1}</b></span>
        </button>;
      })}
    </div>
  </div>;
}
