// The timeline layout, built in Egg: records as bars over time. A horizontal axis of months and weeks, one
// row per record, only the rows on screen drawn. It scrolls both ways inside the view and nowhere else.
import { type Collection, type EggRecord, type Field, fieldOf, parseDate, valueOf } from "@egg/schema";
import { useVirtualizer } from "@tanstack/react-virtual";
import { useLayoutEffect, useMemo } from "react";
import { Addr } from "../../core/addr.tsx";
import { type LayoutProps, useEgg } from "../../core/runtime.ts";
import { titleField, titleOf, useBox } from "./shared.tsx";

const DAY = 86_400_000;
const between = (a: Date, b: Date) => Math.round((b.getTime() - a.getTime()) / DAY);
const day = (d: Date, by = 0) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + by);

type Span = { from: Date; to: Date };

function spanOf(record: EggRecord, start: Field, end: Field | undefined, collection: Collection): Span | null {
  const edge = (f: Field, side: "start" | "end") => {
    const v = valueOf(record, f, collection);
    return parseDate(f.type === "date-range" ? (v as { start?: unknown; end?: unknown } | null)?.[side] : v);
  };
  const from = edge(start, "start");
  if (!from) return null;
  const to = (end ? edge(end, "end") : null) ?? edge(start, "end") ?? from;
  return { from, to: to < from ? from : to };
}

/** The whole months that hold every bar, and how wide a day is drawn: wide for a season, narrow for years. */
function scaleOf(spans: (Span | null)[]) {
  let min: Date | null = null, max: Date | null = null;
  for (const s of spans) {
    if (!s) continue;
    if (!min || s.from < min) min = s.from;
    if (!max || s.to > max) max = s.to;
  }
  const today = day(new Date());
  const first = new Date((min ?? today).getFullYear(), (min ?? today).getMonth(), 1);
  const last = new Date((max ?? today).getFullYear(), (max ?? today).getMonth() + 1, 0);
  const total = between(first, last) + 1;
  const wide = total <= 93 ? 28 : total <= 400 ? 10 : total <= 1500 ? 4 : 2;
  return { first, total, dayWidth: Math.min(wide, Math.max(0.25, 60_000 / total)) };
}

function ticks(first: Date, total: number, dayWidth: number) {
  const months: { key: string; left: number; width: number; label: string }[] = [];
  for (let m = new Date(first); between(first, m) < total; m = new Date(m.getFullYear(), m.getMonth() + 1, 1)) {
    const width = new Date(m.getFullYear(), m.getMonth() + 1, 0).getDate() * dayWidth;
    const year = m.getMonth() === 0 || months.length === 0;
    const label = width >= 44 ? m.toLocaleDateString(undefined, { month: "short", year: year ? "numeric" : undefined }) : m.getMonth() === 0 ? String(m.getFullYear()) : "";
    months.push({ key: `${m.getFullYear()}-${m.getMonth()}`, left: between(first, m) * dayWidth, width, label });
  }
  const weeks: { key: number; left: number; label: string }[] = [];
  if (dayWidth >= 4) {
    for (let i = (8 - first.getDay()) % 7; i < total; i += 7) weeks.push({ key: i, left: i * dayWidth, label: String(day(first, i).getDate()) });
  }
  return { months, weeks };
}

export function Timeline({ view, collection, rows, height, address }: LayoutProps) {
  "use no memo";
  const rt = useEgg();
  const [scroll, box] = useBox<HTMLDivElement>();
  const settings = view.layouts.timeline;
  const dated = (f: Field | undefined) => (f && (f.type === "date" || f.type === "date-range") ? f : undefined);
  const start = dated(settings ? fieldOf(collection, settings.start) : undefined) ?? collection.fields.find((f) => !f.hidden && f.type === "date-range") ?? collection.fields.find((f) => !f.hidden && f.type === "date");
  const end = dated(settings?.end ? fieldOf(collection, settings.end) : undefined);
  const title = titleField(collection);
  const spans = useMemo(() => rows.map((r) => (start ? spanOf(r, start, end, collection) : null)), [rows, start, end, collection]);
  const { first, total, dayWidth } = useMemo(() => scaleOf(spans), [spans]);
  const { months, weeks } = useMemo(() => ticks(first, total, dayWidth), [first.getTime(), total, dayWidth]);

  const labelWidth = box.width < 480 ? 120 : 184;
  const axisHeight = weeks.length ? 44 : 24;
  const rowHeight = box.row + 4;
  const width = total * dayWidth;
  const today = between(first, day(new Date()));
  const virtualizer = useVirtualizer({ count: rows.length, getScrollElement: () => scroll.current, estimateSize: () => rowHeight, getItemKey: (i) => rows[i]!.id, scrollMargin: axisHeight, overscan: 8 });
  useLayoutEffect(() => virtualizer.measure(), [rowHeight]);
  // Opens on today when today is on the axis. Reading and scrolling only: nothing is written.
  useLayoutEffect(() => {
    if (scroll.current && today >= 0 && today < total) scroll.current.scrollLeft = Math.max(0, today * dayWidth - (scroll.current.clientWidth - labelWidth) / 3);
  }, [first.getTime(), dayWidth, box.width > 0]);

  return (
    <div className="egg-timeline" ref={scroll} style={{ height }}>
      <div className="egg-tl-inner" style={{ width: labelWidth + width }}>
        <div className="egg-tl-axis" style={{ height: axisHeight }}>
          <div className="egg-tl-corner" style={{ width: labelWidth }} />
          <div className="egg-tl-scale" style={{ width }}>
            {months.map((m) => <span key={m.key} className="egg-tl-month" style={{ left: m.left, width: m.width }}><span className="egg-label" style={{ left: labelWidth }}>{m.label}</span></span>)}
            {weeks.map((w) => <span key={w.key} className="egg-tl-week egg-num" style={{ left: w.left }}>{w.label}</span>)}
          </div>
        </div>
        <div className="egg-tl-body" style={{ height: virtualizer.getTotalSize() }}>
          <div className="egg-tl-grid" style={{ left: labelWidth, width }}>
            {months.map((m) => <span key={m.key} className="egg-tl-line" style={{ left: m.left }} />)}
            {today >= 0 && today < total && <span className="egg-tl-today" style={{ left: (today + 0.5) * dayWidth }} />}
          </div>
          {virtualizer.getVirtualItems().map((item) => {
            const record = rows[item.index]!;
            const span = spans[item.index];
            const label = titleOf(record, collection, rt.labelOf, title);
            const open = () => rt.open({ record: record.id });
            return (
              <Addr key={record.id} addr={`${address}/record:${record.id}`} kind="record" label={label} className="egg-tl-row" style={{ height: item.size, top: item.start - axisHeight }}>
                <button type="button" className="egg-bare egg-tl-label" style={{ width: labelWidth }} onClick={open}><span>{label}</span></button>
                {span && <button type="button" className="egg-bare egg-tl-bar" aria-label={label} onClick={open}
                  style={{ left: labelWidth + between(first, span.from) * dayWidth, width: Math.max(6, (between(span.from, span.to) + 1) * dayWidth - 2) }} />}
              </Addr>
            );
          })}
        </div>
      </div>
    </div>
  );
}
