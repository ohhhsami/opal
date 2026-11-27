// The calendar layout: a month, or a week, of records placed by a date field. FullCalendar draws the grid with no theme
// of its own: every class it uses is one of Egg's, styled from tokens. Dragging a record to another day sets
// the date.
import { type Field, fieldOf, iso, parseDate, valueOf } from "@egg/schema";
import FullCalendar, { type ButtonInfo, type DatesSetInfo, type DayCellInfo, type EventClickInfo, type EventDisplayInfo, type EventDropInfo, type EventInput, type MoreLinkHandler } from "@fullcalendar/react";
import dayGridPlugin from "@fullcalendar/react/daygrid";
import interactionPlugin from "@fullcalendar/react/interaction";
import { useEffect, useMemo, useRef, useState } from "react";
import { Addr } from "../../core/addr.tsx";
import { Icon } from "../../core/icon.tsx";
import { type LayoutProps, useEgg } from "../../core/runtime.ts";
import { titleField, titleOf } from "./shared.tsx";

const PLUGINS = [dayGridPlugin, interactionPlugin];
const TOOLBAR = { start: "title", end: "dayGridWeek,dayGridMonth today prev,next" };
const SPANS = { week: "dayGridWeek", month: "dayGridMonth" } as const;
const BUTTONS = {
  today: { text: "Today" },
  dayGridWeek: { text: "Week", iconContent: () => <Icon name="calendar" size={13} />, display: "icon-text" as const },
  dayGridMonth: { text: "Month", iconContent: () => <Icon name="layout-grid" size={13} />, display: "icon-text" as const },
  prev: { iconContent: () => <Icon name="chevron-left" size={14} /> },
  next: { iconContent: () => <Icon name="chevron-right" size={14} /> },
};
const VIEWS = { dayGridMonth: { titleFormat: { month: "long", year: "numeric" } }, dayGridWeek: { titleFormat: { month: "short", day: "numeric" } } } as const;
const buttonClass = (info: ButtonInfo) => (info.isIconOnly ? "egg-icon-button" : `egg-button egg-cal-button${info.isSelected ? " egg-cal-on" : ""}`);
const dayClass = (info: DayCellInfo) => `egg-cal-day${info.isToday ? " egg-cal-today" : ""}${info.isOther ? " egg-cal-other" : ""}`;
const eventClass = (info: EventDisplayInfo) => `egg-cal-event${info.isDragging ? " egg-cal-dragging" : ""}${info.isStart ? " egg-cal-start" : ""}${info.isEnd ? " egg-cal-end" : ""}`;
// FullCalendar opens its own popover, in a portal on the page, unless the handler returns something that is
// neither empty nor a view name. Egg's stays inside the panel.
const HANDLED = true as unknown as string;
const POP = { width: 228, head: 30, row: 28, most: 8 };

type More = { day: string; items: { id: string; title: string }[]; left: number; top: number };

const shift = (day: string, by: number): string => {
  const d = parseDate(day)!;
  return iso(new Date(d.getFullYear(), d.getMonth(), d.getDate() + by));
};

/** A record's day, or days, as FullCalendar wants them: the end is the day after the last one. */
function span(value: unknown, field: Field): { start: string; end?: string } | null {
  if (field.type === "date-range") {
    const v = value as { start?: string; end?: string } | null;
    if (!v?.start || !parseDate(v.start)) return null;
    return { start: v.start.slice(0, 10), end: shift(v.end && parseDate(v.end) ? v.end : v.start, 1) };
  }
  return typeof value === "string" && parseDate(value) ? { start: value.slice(0, 10) } : null;
}

/** Where an element sits inside one of its positioned ancestors, in layout pixels: true in a tilted panel too. */
function offsetIn(el: HTMLElement, root: HTMLElement): { left: number; top: number } {
  let left = 0, top = 0;
  for (let n: HTMLElement | null = el; n && n !== root; n = n.offsetParent as HTMLElement | null) { left += n.offsetLeft; top += n.offsetTop; }
  return { left, top };
}

export function Calendar({ view, collection, rows, height, address, saveView }: LayoutProps) {
  const rt = useEgg();
  const wrap = useRef<HTMLDivElement>(null);
  const pop = useRef<HTMLDivElement>(null);
  const [more, setMore] = useState<More | null>(null);
  const chosen = view.layouts.calendar?.date;
  const shownSpan = view.layouts.calendar?.span ?? "month";
  const field = (chosen ? fieldOf(collection, chosen) : undefined) ?? collection.fields.find((f) => !f.hidden && (f.type === "date" || f.type === "date-range"));
  const title = titleField(collection);
  const events = useMemo<EventInput[]>(() => {
    if (!field) return [];
    const list: EventInput[] = [];
    for (const r of rows) {
      const days = span(valueOf(r, field, collection), field);
      if (days) list.push({ id: r.id, title: titleOf(r, collection, rt.labelOf, title), allDay: true, ...days });
    }
    return list;
  }, [rows, field, collection, title]);
  useEffect(() => {
    if (!more) return;
    const away = (e: MouseEvent) => { if (!pop.current?.contains(e.target as Node)) setMore(null); };
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") setMore(null); };
    document.addEventListener("mousedown", away);
    document.addEventListener("keydown", key);
    return () => { document.removeEventListener("mousedown", away); document.removeEventListener("keydown", key); };
  }, [more]);
  if (!field) return <div className="egg-cal-wrap" style={{ height }} />;

  const open = (id: string) => { setMore(null); rt.open({ record: id }); };
  const drop = (info: EventDropInfo) => {
    const start = info.event.startStr.slice(0, 10);
    const end = info.event.endStr ? shift(info.event.endStr.slice(0, 10), -1) : start;
    rt.use("calendar:move");
    void rt.ops([{ op: "record.update", id: info.event.id, set: { [field.id]: field.type === "date-range" ? { start, end } : start } }]).catch(() => info.revert());
  };
  // Week or month is kept on the view, so it opens the way it was left.
  const shown = (info: DatesSetInfo) => {
    const next = info.view.type === SPANS.week ? "week" : "month";
    if (next !== shownSpan) saveView({ layouts: { ...view.layouts, calendar: { ...view.layouts.calendar, date: field.id, span: next } } }, next === "week" ? "Show a week" : "Show a month");
  };
  const content = (info: EventDisplayInfo) => (
    <Addr as="span" addr={`${address}/record:${info.event.id}`} kind="record" label={info.event.title} className="egg-cal-event-text">{info.event.title}</Addr>
  );
  const showMore: MoreLinkHandler = (info) => {
    const box = wrap.current;
    if (!box) return HANDLED;
    const at = offsetIn(info.jsEvent.target as HTMLElement, box);
    const items = info.allSegs.map((s) => ({ id: s.event.id, title: s.event.title }));
    const tall = POP.head + Math.min(items.length, POP.most) * POP.row + 8;
    setMore({
      day: info.date.toLocaleDateString(undefined, { day: "numeric", month: "short" }), items,
      left: Math.max(0, Math.min(at.left, box.clientWidth - POP.width)), top: Math.max(0, Math.min(at.top - POP.head, height - tall)),
    });
    return HANDLED;
  };

  return (
    <div className="egg-cal-wrap" ref={wrap} style={{ height }}>
      <FullCalendar
        plugins={PLUGINS} initialView={SPANS[shownSpan]} views={VIEWS} datesSet={shown} height={height} events={events} firstDay={1} fixedWeekCount={false} expandRows dayMaxEvents
        editable={field.type !== "formula"} eventDurationEditable={false} dragRevertDuration={0}
        headerToolbar={TOOLBAR} buttons={BUTTONS}
        eventContent={content} eventDrop={drop} eventClick={(info: EventClickInfo) => open(info.event.id)} moreLinkClick={showMore}
        className="egg-cal" viewClass="egg-cal-view" toolbarClass="egg-cal-bar" toolbarSectionClass="egg-cal-bar-part" toolbarTitleClass="egg-cal-title"
        buttonGroupClass="egg-cal-buttons" buttonClass={buttonClass}
        dayHeaderRowClass="egg-cal-weekdays" dayHeaderClass="egg-cal-weekday" dayHeaderInnerClass="egg-label"
        dayRowClass="egg-cal-week" dayCellClass={dayClass} dayCellTopClass="egg-cal-day-top" dayCellTopInnerClass="egg-cal-day-number"
        eventClass={eventClass} blockEventInnerClass="egg-cal-event-inner" rowMoreLinkClass="egg-cal-more" highlightClass="egg-cal-highlight"
      />
      {more && (
        <div ref={pop} className="egg-cal-pop" role="dialog" style={{ left: more.left, top: more.top, width: POP.width }}>
          <div className="egg-label egg-cal-pop-day" style={{ height: POP.head }}>{more.day}</div>
          <div className="egg-cal-pop-list" style={{ maxHeight: POP.most * POP.row }}>
            {more.items.map((item) => (
              <Addr key={item.id} addr={`${address}/record:${item.id}`} kind="record" label={item.title}>
                <button type="button" className="egg-menu-item" onClick={() => open(item.id)}><span>{item.title}</span></button>
              </Addr>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
