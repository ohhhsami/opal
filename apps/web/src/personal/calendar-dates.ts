import type { PersonalRow } from "@egg/schema";
export const calendarViews = ["Agenda", "Day", "3 days", "Week", "Month"] as const;
export type CalendarView = (typeof calendarViews)[number];
export const dateOf = (s: string) => new Date(s.length === 10 ? s + "T00:00:00" : s);
export const iso = (d: Date) =>
  [d.getFullYear(), String(d.getMonth() + 1).padStart(2, "0"), String(d.getDate()).padStart(2, "0")].join("-");
export const offsetDay = (d: Date, delta: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + delta);
export const periodStart = (view: CalendarView, d: Date) =>
  view === "Week"
    ? offsetDay(d, -d.getDay())
    : view === "Month" || view === "Agenda"
      ? new Date(d.getFullYear(), d.getMonth(), 1)
      : offsetDay(d, 0);
export function onDay(r: PersonalRow, d: Date) {
  if (!r.date) return false;
  const day = iso(d),
    start = iso(dateOf(r.date));
  if (day === start) return true;
  if (!r.endsAt || day < start) return false;
  return r.date.length === 10 ? day <= r.endsAt.slice(0, 10) : d.getTime() < dateOf(r.endsAt).getTime();
}
export const eventTime = (r: PersonalRow) =>
  r.date?.length === 10 ? "All day" : dateOf(r.date!).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
export type Slot = { row: PersonalRow; start: number; end: number; lane: number; lanes: number };
export function daySlots(rows: PersonalRow[], d: Date): Slot[] {
  const day = iso(d);
  const minutes = (date: Date) => date.getHours() * 60 + date.getMinutes();
  const slots = rows
    .filter((r) => r.date && r.date.length > 10 && onDay(r, d))
    .map((row) => {
      const from = dateOf(row.date!),
        to = row.endsAt ? dateOf(row.endsAt) : null;
      const start = iso(from) === day ? minutes(from) : 0;
      const end = to ? (iso(to) > day ? 1440 : minutes(to)) : start;
      return { row, start, end: Math.min(1440, Math.max(end, start + 30)), lane: 0, lanes: 1 };
    })
    .sort((a, b) => a.start - b.start || b.end - a.end || a.row.title.localeCompare(b.row.title));
  let cluster: Slot[] = [],
    until: number[] = [];
  const finish = () => {
    for (const item of cluster) item.lanes = until.length;
    cluster = [];
    until = [];
  };
  for (const slot of slots) {
    if (until.length && until.every((e) => e <= slot.start)) finish();
    let lane = until.findIndex((e) => e <= slot.start);
    if (lane < 0) lane = until.length;
    until[lane] = slot.end;
    slot.lane = lane;
    cluster.push(slot);
  }
  finish();
  return slots;
}
