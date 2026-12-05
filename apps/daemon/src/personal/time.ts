/// <reference lib="esnext.temporal" />
import type { PersonalMapping, PersonalRow } from "@egg/schema";

export type Window = { start: string; end: string; zone: string; now: number };
export function day(at: number, zone: string) {
  return Temporal.Instant.fromEpochMilliseconds(at).toZonedDateTimeISO(zone).toPlainDate().toString();
}
export function range(zone: string, start?: string | null, end?: string | null, now = Date.now()): Window {
  const today = Temporal.PlainDate.from(day(now, zone));
  const a = start ? Temporal.PlainDate.from(start) : today;
  const b = end ? Temporal.PlainDate.from(end) : a.add({ days: 90 });
  const days = a.until(b).days;
  if (days < 0 || days > 366) throw new Error("Choose up to one year");
  return { start: a.toString(), end: b.toString(), zone, now };
}
export const instant = (s: string, zone: string) => {
  try {
    return Temporal.Instant.from(s).epochMilliseconds;
  } catch {
    return Temporal.PlainDateTime.from(s).toZonedDateTime(zone).epochMilliseconds;
  }
};
export function localDay(s: string, zone: string) {
  return s.length === 10 ? s : day(instant(s, zone), zone);
}

export function occurrences(row: PersonalRow, repeat: PersonalMapping["repeat"], w: Window, states: Map<string, string>): PersonalRow[] {
  if (!repeat || !row.date) return [row];
  const allDay = row.date.length === 10;
  const base = Temporal.Instant.fromEpochMilliseconds(instant(row.date, repeat.zone)).toZonedDateTimeISO(repeat.zone);
  const local = base.toPlainDate();
  const today = Temporal.PlainDate.from(day(w.now, repeat.zone));
  const isTask = row.kind === "tasks";
  const indexAt = (date: Temporal.PlainDate) => Math.floor(local.until(date).days / repeat.days);
  let first = Math.max(0, isTask ? indexAt(today) : indexAt(Temporal.PlainDate.from(w.start)) - 1);
  const last = isTask ? first + 1 + states.size : indexAt(Temporal.PlainDate.from(w.end)) + 1;
  // Accountable tasks keep older exceptions and group outstanding occurrences under one row.
  if (isTask && repeat.retainMissed) first = 0;
  if (!isTask && row.endsAt)
    first = Math.max(0, first - Math.ceil((instant(row.endsAt, repeat.zone) - instant(row.date, repeat.zone)) / (86400000 * repeat.days)));
  const indices = new Set<number>();
  for (let i = first; i <= last; i++) {
    indices.add(i);
    if (
      isTask &&
      i > Math.max(0, indexAt(today)) &&
      !states.has(
        row.key +
          "@" +
          base
            .add({ days: i * repeat.days })
            .toPlainDateTime()
            .toString() +
          "[" +
          repeat.zone +
          "]",
      )
    )
      break;
  }
  const prefix = row.key + "@";
  for (const [key, value] of states) {
    if (!key.startsWith(prefix) || !value.startsWith("move:")) continue;
    const date = key.slice(prefix.length, prefix.length + 10);
    const i = indexAt(Temporal.PlainDate.from(date));
    if (i >= 0) indices.add(i);
  }
  const out: PersonalRow[] = [];
  for (const i of indices) {
    const scheduled = base.add({ days: i * repeat.days });
    const occurrence = scheduled.toPlainDateTime().toString() + "[" + repeat.zone + "]";
    const key = prefix + occurrence;
    const exception = states.get(key);
    if (exception === "done" || exception === "skip") continue;
    const date = exception?.startsWith("move:")
      ? exception.slice(5)
      : allDay
        ? scheduled.toPlainDate().toString()
        : scheduled.toInstant().toString();
    const endsAt =
      row.endsAt &&
      (allDay
        ? Temporal.PlainDate.from(date.slice(0, 10))
            .add({ days: local.until(Temporal.PlainDate.from(row.endsAt.slice(0, 10))).days })
            .toString()
        : Temporal.Instant.fromEpochMilliseconds(
            instant(date, repeat.zone) + instant(row.endsAt, repeat.zone) - instant(row.date, repeat.zone),
          ).toString());
    out.push({ ...row, key, occurrence, series: row.key, repeat: { days: repeat.days, zone: repeat.zone }, date, endsAt });
  }
  out.sort((a, b) => instant(a.date!, w.zone) - instant(b.date!, w.zone));
  if (!isTask) return out;
  const current = out[0];
  return current ? [{ ...current, overdueCount: out.filter((r) => localDay(r.date!, w.zone) < today.toString()).length }] : [];
}
