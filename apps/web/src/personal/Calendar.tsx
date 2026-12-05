import { entryColor } from "./entry-tone.ts";
import { Icon } from "@egg/blocks";
import type { PersonalRow } from "@egg/schema";

import { eventTime, iso, dateOf, onDay } from "./calendar-dates.ts";
import type { CSSProperties } from "react";
import { openOriginal } from "./store.ts";
export { dateOf, iso } from "./calendar-dates.ts";
type DateProps = {
  month: Date;
  selectMonth: (d: Date) => void;
  selected: string;
  choose: (d: string) => void;
  rows: PersonalRow[];
  full: boolean;
  openDay: (d: Date) => void;
};
export function CalendarBoard({ month, selectMonth, selected, choose, rows, full, openDay }: DateProps) {
  const first = new Date(month.getFullYear(), month.getMonth(), 1);
  const last = new Date(month.getFullYear(), month.getMonth() + 1, 0);
  const now = iso(new Date());
  const move = (n: number) => selectMonth(new Date(month.getFullYear(), month.getMonth() + n, 1));
  const ordered = rows
    .filter((r) => r.date)
    .sort((a, b) => dateOf(a.date!).getTime() - dateOf(b.date!).getTime() || a.title.localeCompare(b.title));
  return (
    <section aria-label="Calendar dates" className="pw-dateboard" data-full={full || undefined}>
      <header>
        <strong>{month.toLocaleDateString(undefined, { month: "long", year: "numeric" })}</strong>
        {iso(month).slice(0, 7) !== now.slice(0, 7) && (
          <button type="button" className="egg-button" onClick={() => selectMonth(new Date())}>
            Today
          </button>
        )}
        <button className="egg-icon-button" aria-label="Previous month" onClick={() => move(-1)}>
          <Icon name="chevron-left" size={14} />
        </button>
        <button className="egg-icon-button" aria-label="Next month" onClick={() => move(1)}>
          <Icon name="chevron-right" size={14} />
        </button>
      </header>
      {full ? (
        <div className="pw-grid pw-month-board">
          {Array.from({ length: 7 }, (_, i) => (
            <span key={"weekday" + i} className="pw-weekday">
              {new Date(2024, 0, 7 + i).toLocaleDateString(undefined, { weekday: "short" })}
            </span>
          ))}
          {Array.from({ length: Math.ceil((first.getDay() + last.getDate()) / 7) * 7 }, (_, i) => {
            const number = i - first.getDay() + 1;
            if (number < 1 || number > last.getDate()) return <div aria-hidden="true" className="pw-month-pad" key={i} />;
            const d = new Date(first.getFullYear(), first.getMonth(), number),
              day = iso(d),
              items = ordered.filter((r) => onDay(r, d));
            const label =
              d.toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" }) + " · " + items.length + " appointments";
            return (
              <div className="pw-month-day" role="group" aria-label={label} key={day} data-day={day}>
                <button
                  className="pw-day-number"
                  aria-label={label}
                  aria-current={day === now ? "date" : undefined}
                  onClick={() => openDay(d)}
                >
                  <span>{number}</span>
                  {!!items.length && (
                    <small>
                      {items.slice(0, 3).map((r) => (
                        <i key={r.key} style={{ background: entryColor(r) }} />
                      ))}
                      {items.length > 3 && items.length}
                    </small>
                  )}
                </button>
                <div className="pw-month-events">
                  {items.slice(0, 3).map((e) => (
                    <button
                      className="pw-month-event"
                      title={eventTime(e) + " · " + e.title}
                      key={e.key}
                      onClick={() => openOriginal(e.source, e.title)}
                      style={{ "--event-color": entryColor(e) } as CSSProperties}
                    >
                      {e.date!.length > 10 && (
                        <time>
                          {dateOf(e.date!).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit", hourCycle: "h23" })}
                        </time>
                      )}
                      <span>{e.title}</span>
                    </button>
                  ))}
                  {items.length > 3 && (
                    <button className="pw-more-events" onClick={() => openDay(d)}>
                      +{items.length - 3} more
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="pw-grid">
          {["S", "M", "T", "W", "T", "F", "S"].map((d, i) => (
            <small key={i}>{d}</small>
          ))}
          {Array.from({ length: first.getDay() }, (_, i) => (
            <span key={"pad-" + i} />
          ))}
          {Array.from({ length: last.getDate() }, (_, i) => {
            const date = new Date(first.getFullYear(), first.getMonth(), i + 1),
              d = iso(date),
              items = ordered.filter((r) => onDay(r, date));
            return (
              <button
                key={d}
                aria-label={d + " · " + items.length + " appointments"}
                aria-pressed={selected === d}
                aria-current={d === now ? "date" : undefined}
                onClick={() => choose(selected === d ? "" : d)}
              >
                <span>{i + 1}</span>
                {!!items.length && <i />}
              </button>
            );
          })}
        </div>
      )}
    </section>
  );
}
