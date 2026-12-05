import { entryColor } from "./entry-tone.ts";
import { useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { Icon } from "@egg/blocks";
import type { PersonalRow } from "@egg/schema";
import { daySlots, eventTime, iso, offsetDay, onDay, periodStart, type CalendarView } from "./calendar-dates.ts";
import { openOriginal } from "./store.ts";
type Props = { view: CalendarView; date: Date; rows: PersonalRow[]; navigate: (d: Date) => void; openDay: (d: Date) => void };
export function TimeCalendar({ view, date, rows, navigate, openDay }: Props) {
  const count = view === "Week" ? 7 : view === "3 days" ? 3 : 1,
    first = periodStart(view, date);
  const days = Array.from({ length: count }, (_, i) => offsetDay(first, i));
  const host = useRef<HTMLElement>(null),
    [narrow, setNarrow] = useState(false),
    [selection, pick] = useState("");
  useLayoutEffect(() => {
    if (!host.current) return;
    const el = host.current;
    const fit = () => setNarrow(el.clientWidth < (count === 7 ? 620 : 320));
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(el);
    return () => observer.disconnect();
  }, [count]);
  const compact = narrow && count > 1;
  const selected = days.find((d) => iso(d) === selection) ?? days.find((d) => iso(d) === iso(date)) ?? days[0];
  const visible = compact ? [selected] : days;
  const slots = visible.map((d) => daySlots(rows, d)),
    all = visible.map((d) => rows.filter((r) => r.date?.length === 10 && onDay(r, d)));
  const hasAll = all.some((a) => a.length > 0),
    scroll = useRef<HTMLDivElement>(null),
    start = iso(visible[0]);
  const initialHour = Math.max(0, Math.floor(Math.min(8 * 60, ...slots.flat().map((s) => s.start)) / 60) - 1);
  useLayoutEffect(() => {
    if (scroll.current) {
      scroll.current.scrollTop = initialHour * 64;
      scroll.current.scrollLeft = 0;
    }
  }, [start, count, initialHour]);
  const label =
    count === 1
      ? first.toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric", year: "numeric" })
      : new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric", year: "numeric" }).formatRange(first, days.at(-1)!);
  return (
    <section ref={host} className="pw-time-calendar" aria-label={view + " schedule"}>
      <header className="pw-cal-nav">
        <strong>{label}</strong>
        <button className="egg-button" onClick={() => navigate(new Date())}>
          Today
        </button>
        <button
          className="egg-icon-button"
          aria-label={"Previous " + view.toLowerCase()}
          onClick={() => navigate(offsetDay(first, -count))}
        >
          <Icon name="chevron-left" size={16} />
        </button>
        <button className="egg-icon-button" aria-label={"Next " + view.toLowerCase()} onClick={() => navigate(offsetDay(first, count))}>
          <Icon name="chevron-right" size={16} />
        </button>
      </header>
      {compact && (
        <nav className="pw-period-strip" aria-label={view + " days"} style={{ "--days": count } as CSSProperties}>
          {days.map((d) => (
            <button
              key={iso(d)}
              aria-pressed={iso(selected) === iso(d)}
              aria-label={iso(d) + " · " + rows.filter((r) => onDay(r, d)).length + " appointments"}
              onClick={() => pick(iso(d))}
            >
              <small>{d.toLocaleDateString(undefined, { weekday: "narrow" })}</small>
              <b>{d.getDate()}</b>
            </button>
          ))}
        </nav>
      )}
      <div className="pw-time-scroll" ref={scroll} tabIndex={0} aria-label="Schedule hours">
        <div className="pw-time-sheet" style={{ "--days": visible.length } as CSSProperties}>
          <div className="pw-time-head">
            <span />
            {visible.map((d) => (
              <button
                className="egg-bare"
                key={iso(d)}
                aria-current={iso(d) === iso(new Date()) ? "date" : undefined}
                onClick={() => openDay(d)}
              >
                {d.toLocaleDateString(undefined, { weekday: "short" })}
                <b>{d.getDate()}</b>
              </button>
            ))}
            {hasAll && (
              <>
                <small>All day</small>
                {all.map((list, i) => (
                  <div className="pw-all-day" key={i}>
                    {list.map((r) => (
                      <button
                        key={r.key}
                        style={{ "--event-color": entryColor(r) } as CSSProperties}
                        onClick={() => openOriginal(r.source, r.title)}
                      >
                        {r.title}
                      </button>
                    ))}
                  </div>
                ))}
              </>
            )}
          </div>
          <div className="pw-time-columns">
            <div className="pw-hours">
              {Array.from({ length: 24 }, (_, i) => (
                <small key={i}>{String(i).padStart(2, "0")}:00</small>
              ))}
            </div>
            {slots.map((column, i) => (
              <div className="pw-time-day" key={iso(visible[i])}>
                {column.map(({ row, start, end, lane, lanes }) => (
                  <button
                    className="pw-time-event"
                    key={row.key}
                    aria-label={eventTime(row) + " " + row.title}
                    title={eventTime(row) + " · " + row.title}
                    onClick={() => openOriginal(row.source, row.title)}
                    style={
                      {
                        top: (start / 1440) * 100 + "%",
                        height: ((end - start) / 1440) * 100 + "%",
                        left: (lane / lanes) * 100 + "%",
                        width: 100 / lanes + "%",
                        "--event-color": entryColor(row),
                      } as CSSProperties
                    }
                  >
                    <time>{eventTime(row)}</time>
                    <strong>{row.title}</strong>
                  </button>
                ))}
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
