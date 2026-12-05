import "./browse.css";
import "./studio.css";
import { Curios } from "./Curios.tsx";
import { Thread, useReadingPane } from "./Thread.tsx";
import { calendarViews, periodStart, onDay, type CalendarView } from "./calendar-dates.ts";
import { TimeCalendar } from "./TimeCalendar.tsx";
import "./calendar.css";
import { CalendarBoard, dateOf, iso } from "./Calendar.tsx";
import { PassCard, ListMeter } from "./Highlights.tsx";
import { Icon } from "@egg/blocks";
import { placeNames, type PersonalPlace, type PersonalRow } from "@egg/schema";
import { Fragment, useEffect, useRef, useState } from "react";
import { calendarPaint, entryColor } from "./entry-tone.ts";
import type { CSSProperties } from "react";
import { useStore } from "../state.ts";
import { Sheet } from "../views/overlays.tsx";
import { Folders } from "./Folders.tsx";
import { act, pin, linkedView, calendarStart, invalidate, openOriginal, usePersonal } from "./store.ts";
import "./workspace.css";
import "./layouts.css";

function group(r: PersonalRow) {
  if (r.kind === "inbox") return r.unread ? "Unread" : "Read";
  if (r.kind === "lists") return r.context;
  if (!r.date) return "Undated";
  const d = dateOf(r.date),
    today = iso(new Date()),
    key = iso(d);
  if (key < today && ["waiting", "tasks"].includes(r.kind)) return "Overdue";
  if (key === today) return "Today";
  const next = new Date();
  next.setDate(next.getDate() + 1);
  if (key === iso(next) && r.kind === "calendar") return "Tomorrow";
  if (r.kind === "tasks") return "Upcoming";
  return d.toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" });
}
export function Workspace({ place, hidden }: { place: PersonalPlace; hidden: boolean }) {
  const s = usePersonal();
  const [page, paging] = useState(0),
    [calendarView, setCalendarView] = useState<CalendarView>(
      () => calendarViews.find((v) => v.toLowerCase() === linkedView("calendar")) ?? "Agenda",
    ),
    [month, setMonth] = useState(() => new Date()),
    [selected, choose] = useState("");
  const mode = calendarView === "Month";
  const timed = place === "calendar" && !["Agenda", "Month"].includes(calendarView);
  const monthStart = iso(new Date(month.getFullYear(), month.getMonth(), 1));
  const currentMonth = monthStart.slice(0, 7) === iso(new Date()).slice(0, 7);
  const [details, detail] = useState(""),
    [expanded, expand] = useState(""),
    [code, showCode] = useState("");
  const list = useRef<HTMLElement>(null),
    focus = useRef<HTMLElement | null>(null);
  useEffect(() => {
    if (!hidden) focus.current?.focus({ preventScroll: true });
  }, [hidden]);
  useEffect(() => {
    if (place === "calendar" && calendarView !== "Agenda") calendarStart(iso(periodStart(calendarView, month)));
    return () => calendarStart("");
  }, [place]);
  const [lane, setLane] = useState("");
  const thread = useStore((s) => (s.nav.personalSource?.kind === "thread" ? s.nav.personalSource.id : undefined));
  const wide = useReadingPane();
  const total = s.rows.filter((r) => r.kind === place);
  const [query, search] = useState(""),
    [source, filterSource] = useState(""),
    [unread, filterUnread] = useState(false);
  const sources = [...new Set(total.map((r) => r.context))].sort();
  const needle = query.trim().toLocaleLowerCase();
  const browse = !["folders", "curios", "calendar"].includes(place);
  const size = place === "inbox" ? 20 : place === "tasks" ? 16 : place === "calendar" ? 8 : 12;
  const sorted = total
    .filter(
      (r) =>
        (!source || r.context === source) &&
        (!unread || !!r.unread) &&
        (!needle ||
          [r.title, r.context, r.party, r.preview, ...(r.children ?? []).map((c) => c.title)].some((v) =>
            v?.toLocaleLowerCase().includes(needle),
          )),
    )
    .filter((r) => place !== "tasks" || !lane || group(r) === lane)
    .filter(
      (r) =>
        place !== "calendar" ||
        (!selected && !mode && currentMonth) ||
        (r.date && (selected ? onDay(r, dateOf(selected)) : iso(dateOf(r.date)).slice(0, 7) === iso(month).slice(0, 7))),
    )
    .sort((a, b) => {
      if (place === "inbox") return Number(!!b.unread) - Number(!!a.unread) || String(b.date).localeCompare(String(a.date));
      if (place === "lists") return a.context.localeCompare(b.context) || a.title.localeCompare(b.title);
      return (
        (a.date ? dateOf(a.date).getTime() : Infinity) - (b.date ? dateOf(b.date).getTime() : Infinity) || a.title.localeCompare(b.title)
      );
    });
  const pages = Math.max(1, Math.ceil(sorted.length / size)),
    current = Math.min(page, pages - 1);
  const shown = sorted.slice(current * size, (current + 1) * size);
  const credential = s.rows.find((r) => r.key === code && !!r.code);
  useEffect(() => {
    if (!code) return;
    const close = (e: KeyboardEvent) => {
      if (e.key === "Escape") showCode("");
    };
    addEventListener("keydown", close);
    return () => removeEventListener("keydown", close);
  }, [code]);
  const openDay = (d: Date) => {
    setMonth(d);
    choose("");
    setCalendarView("Day");
    paging(0);
    calendarStart(iso(d));
  };
  const pass = (r: PersonalRow) => {
    if (r.original) openOriginal(r.original);
    else if (r.code) showCode(r.key);
    else openOriginal(r.source);
  };
  const note = (r: PersonalRow) =>
    r.kind === "inbox"
      ? r.preview
      : r.kind === "lists" && r.children
        ? (r.children.some((x) => x.checked !== undefined) ? r.children.filter((x) => x.checked).length + " of " : "") +
          r.children.length +
          " items"
        : [r.party ?? r.context, r.occurrence ? "Repeats" : "", r.overdueCount && r.overdueCount > 1 ? r.overdueCount + " outstanding" : ""]
            .filter(Boolean)
            .join(" · ");
  return (
    <main
      className="pw-surface panel egg-surface"
      data-place={place}
      data-egg-panel
      hidden={hidden}
      ref={list}
      onFocusCapture={(e) => {
        focus.current = e.target as HTMLElement;
      }}
    >
      <header className="panel-head pw-heading">
        <h1 className="home-title">{placeNames[place]}</h1>
        <span className="panel-head-end">
          {s.offline && <small role="status">Offline</small>}
          {!s.pins.includes(place) && <button type="button" className="egg-icon-button" aria-label={`Add ${placeNames[place]} to your rail`} title="Add to rail" onClick={() => pin(place, true)}><Icon name="pin" size={16} /></button>}
          {place === "calendar" && (
            <div role="group" aria-label="Calendar view" className="egg-segmented pw-switch">
              {calendarViews.map((label) => (
                <button
                  key={label}
                  type="button"
                  aria-pressed={calendarView === label}
                  onClick={() => {
                    if (calendarView === label) return;
                    const anchor = selected ? dateOf(selected) : month;
                    setMonth(anchor);
                    setCalendarView(label);
                    choose("");
                    paging(0);
                    calendarStart(label === "Agenda" && currentMonth ? "" : iso(periodStart(label, anchor)));
                  }}
                >
                  {label}
                </button>
              ))}
            </div>
          )}
        </span>
      </header>
      <div
        className="panel-body pw-body"
        data-split={(place === "inbox" && thread && wide) || undefined}
        data-calendar-full={mode || undefined}
      >
        {place === "curios" ? (
          <Curios />
        ) : place === "folders" ? (
          <Folders />
        ) : (
          <>
            {timed && (
              <TimeCalendar
                view={calendarView}
                date={month}
                rows={total}
                openDay={openDay}
                navigate={(d) => {
                  setMonth(d);
                  calendarStart(iso(periodStart(calendarView, d)));
                }}
              />
            )}
            {place === "calendar" && !timed && (
              <CalendarBoard
                openDay={openDay}
                full={mode}
                month={month}
                selectMonth={(d) => {
                  setMonth(d);
                  choose("");
                  paging(0);
                  calendarStart(iso(new Date(d.getFullYear(), d.getMonth(), 1)));
                }}
                selected={selected}
                choose={(d) => {
                  choose(d);
                  paging(0);
                  calendarStart(d || mode || !currentMonth ? monthStart : "");
                }}
                rows={total}
              />
            )}
            {browse && (total.length > 6 || query || source || place === "inbox") && (
              <div className="pw-browse">
                <input
                  className="egg-input"
                  type="search"
                  aria-label={"Search " + placeNames[place]}
                  placeholder={"Search " + placeNames[place].toLowerCase()}
                  value={query}
                  onChange={(e) => {
                    search(e.target.value);
                    paging(0);
                  }}
                />
                {sources.length > 1 && (
                  <select
                    aria-label="Filter by source"
                    value={source}
                    onChange={(e) => {
                      filterSource(e.target.value);
                      paging(0);
                    }}
                  >
                    <option value="">All sources</option>
                    {sources.map((s) => (
                      <option key={s}>{s}</option>
                    ))}
                  </select>
                )}
                {place === "inbox" && (
                  <div className="egg-segmented pw-switch" role="group" aria-label="Inbox filter">
                    {["All", "Unread"].map((label, i) => (
                      <button
                        key={label}
                        aria-pressed={unread === !!i}
                        onClick={() => {
                          filterUnread(!!i);
                          paging(0);
                        }}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                )}
                {total.length > 0 && (
                  <small aria-live="polite">
                    {sorted.length ? current * size + 1 : 0}–{Math.min((current + 1) * size, sorted.length)} of {sorted.length}
                  </small>
                )}
              </div>
            )}
            {place === "tasks" && total.length > 0 && (
              <nav aria-label="Task groups" className="pw-lanes">
                {["Overdue", "Today", "Upcoming", "Undated"].map((g) => (
                  <button
                    key={g}
                    data-occupied={total.some((r) => group(r) === g) || undefined}
                    aria-pressed={lane === g}
                    onClick={() => {
                      setLane(lane === g ? "" : g);
                      paging(0);
                    }}
                  >
                    <strong>{total.filter((r) => group(r) === g).length}</strong>
                    {g}
                  </button>
                ))}
              </nav>
            )}
            {place === "inbox" && thread && wide && <Thread inline id={thread} key={thread} />}
            <div
              className="pw-entries"
              data-shelf={((place === "lists" || place === "passes") && total.length > 3) || undefined}
              hidden={timed || (place === "calendar" && mode)}
              data-month={mode || undefined}
            >
              {place === "inbox" && s.partialHistory && <small>Earlier messages may be missing</small>}
              {!shown.length && (
                <p className="pw-empty">
                  {query || source
                    ? "No matches"
                    : place === "inbox"
                      ? "All caught up"
                      : place === "calendar"
                        ? "No appointments"
                        : place === "tasks"
                          ? "No open tasks"
                          : place === "waiting"
                            ? "Nothing outstanding"
                            : place === "passes"
                              ? "No active passes"
                              : "No lists"}
                </p>
              )}
              {shown.map((r, i) => {
                const g = group(r),
                  linked =
                    place === "calendar"
                      ? s.rows.find(
                          (p) =>
                            p.kind === "passes" &&
                            ((r.bookingKey && p.bookingKey === r.bookingKey) ||
                              p.source.id === r.source.id ||
                              p.source.id === r.original?.id ||
                              p.original?.id === r.source.id ||
                              p.evidence.some((e) => r.evidence.some((a) => e.kind === a.kind && e.id === a.id && e.kind === "record"))),
                        )
                      : undefined;
                const original = () =>
                  place === "lists"
                    ? expand(expanded === r.key ? "" : r.key)
                    : place === "passes"
                      ? pass(r)
                      : openOriginal(r.source, r.title);
                return (
                  <Fragment key={r.key}>
                    {(!i || group(shown[i - 1]) !== g) && (
                      <h2 className="pw-group">
                        {g}
                        <span>{sorted.filter((x) => group(x) === g).length}</span>
                      </h2>
                    )}
                    <div
                      className="pw-section-item"
                      style={{ "--entry-color": entryColor(r), ...(place === "calendar" ? calendarPaint(r) : {}) } as CSSProperties}
                      data-expanded={expanded === r.key || undefined}
                    >
                      {place === "passes" ? (
                        <PassCard row={r} open={() => pass(r)} details={() => detail(details === r.key ? "" : r.key)} />
                      ) : (
                        <div className="pw-row">
                          {r.canComplete && (
                            <button
                              type="button"
                              className="egg-bare focus-mark focus-check"
                              disabled={s.offline}
                              aria-label={"Complete " + r.title}
                              onClick={() => void act(r, "done")}
                            >
                              <Icon name="circle" size={17} />
                            </button>
                          )}
                          {place === "inbox" && (
                            <span className="pw-sender" aria-hidden="true">
                              {r.title.trim().charAt(0)}
                            </span>
                          )}
                          {["lists", "waiting"].includes(place) && (
                            <span className="egg-entry-icon" aria-hidden="true">
                              <Icon name={place === "waiting" ? "clock" : "list-checks"} size={17} />
                            </span>
                          )}
                          {r.date && place !== "inbox" && (
                            <time>
                              {r.date.length > 10 && place === "calendar"
                                ? dateOf(r.date).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" })
                                : place === "calendar"
                                  ? "All day"
                                  : dateOf(r.date).toLocaleDateString(undefined, { month: "short", day: "numeric" })}
                            </time>
                          )}
                          <button className="egg-bare pw-primary" onClick={original}>
                            {r.title}
                            {!!r.unread && <b className="pw-unread">{r.unread}</b>}
                            <small>{note(r)}</small>
                            {place === "lists" && <ListMeter row={r} />}
                          </button>
                          {place === "inbox" && r.date && (
                            <time dateTime={r.date}>
                              {dateOf(r.date).toLocaleDateString(undefined, { month: "short", day: "numeric" })}
                            </time>
                          )}
                          {place === "waiting" && r.thread && (
                            <button className="egg-button" onClick={() => openOriginal({ kind: "thread", id: r.thread! })}>
                              Follow up
                            </button>
                          )}
                          {place === "calendar" && (linked || r.original || r.code) && (
                            <button className="egg-button" onClick={() => pass(linked ?? r)}>
                              Show pass
                            </button>
                          )}
                          <button
                            className="egg-icon-button"
                            aria-label={"Details for " + r.title}
                            aria-expanded={details === r.key}
                            onClick={() => detail(details === r.key ? "" : r.key)}
                          >
                            <Icon name="more-horizontal" size={16} />
                          </button>
                        </div>
                      )}
                      {place === "lists" && total.length > 3 && expanded !== r.key && (
                        <ul className="pw-list-preview">
                          {r.children?.slice(0, 2).map((c) => (
                            <li key={c.id} data-checked={c.checked || undefined}>
                              {c.title}
                            </li>
                          ))}
                        </ul>
                      )}
                      {expanded === r.key &&
                        r.children?.map((x) => (
                          <div className="pw-child" key={x.id}>
                            {x.checked !== undefined && (
                              <input
                                className="egg-check"
                                type="checkbox"
                                aria-label={x.title}
                                checked={x.checked}
                                disabled={s.offline}
                                onChange={() =>
                                  void act(r, "check", {
                                    child: x.id,
                                    childRevision: x.revision,
                                    checked: !x.checked,
                                    ...(x.occurrence ? { childOccurrence: x.occurrence } : {}),
                                  })
                                }
                              />
                            )}
                            <button className="egg-bare" onClick={() => openOriginal({ kind: "record", id: x.id })}>
                              {x.title}
                            </button>
                          </div>
                        ))}
                      {details === r.key && (
                        <div className="pw-details">
                          <small>
                            {r.context} · {isNaN(Date.parse(r.revision)) ? "Latest message" : new Date(r.revision).toLocaleString()}
                          </small>
                          {r.evidence.map((e, i) => (
                            <button key={e.id + i} className="egg-button" onClick={() => openOriginal(e)}>
                              {e.kind === "record" ? "Edit source" : "Open source"}
                              {r.evidence.length > 1 ? " " + (i + 1) : ""}
                            </button>
                          ))}
                          {r.occurrence && (
                            <>
                              <button className="egg-button" disabled={s.offline} onClick={() => void act(r, "skip")}>
                                Skip once
                              </button>
                              <input
                                type="date"
                                aria-label="Move occurrence to"
                                onChange={(e) => {
                                  if (e.target.value) void act(r, "move", { date: e.target.value });
                                }}
                              />
                            </>
                          )}
                          <button className="egg-button" disabled={s.offline} onClick={() => void act(r, "hide")}>
                            Hide from {placeNames[place]}
                          </button>
                        </div>
                      )}
                    </div>
                  </Fragment>
                );
              })}
              {credential && (
                <Sheet title={credential.title} onClose={() => showCode("")}>
                  <output className="pw-code">{credential.code}</output>
                </Sheet>
              )}
              {pages > 1 && (
                <footer className="pw-controls">
                  <button className="egg-button" disabled={!current} onClick={() => paging(current - 1)}>
                    Previous
                  </button>
                  {current + 1} / {pages}
                  <button className="egg-button" disabled={current + 1 === pages} onClick={() => paging(current + 1)}>
                    Next
                  </button>
                </footer>
              )}
            </div>
          </>
        )}
      </div>
    </main>
  );
}
