// Date helpers. Dates are stored as "YYYY-MM-DD"; times, when present, as ISO strings.
export type DateWindow =
  | "today" | "tomorrow" | "yesterday" | "this-week" | "next-week" | "last-week"
  | "this-month" | "next-month" | "last-month" | "this-year" | "past" | "future"
  | "next-7-days" | "next-30-days" | "last-7-days" | "last-30-days";

export const DATE_WINDOWS: DateWindow[] = [
  "today", "tomorrow", "yesterday", "this-week", "next-week", "last-week", "this-month", "next-month",
  "last-month", "this-year", "past", "future", "next-7-days", "next-30-days", "last-7-days", "last-30-days",
];

export const iso = (d: Date): string =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

export function parseDate(value: unknown): Date | null {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}/.test(value)) return null;
  const [y, m, d] = value.slice(0, 10).split("-").map(Number);
  const date = new Date(y!, m! - 1, d!);
  return Number.isNaN(date.getTime()) ? null : date;
}

const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);

/** Inclusive [from, to] day bounds of a named window. Weeks start on Monday. */
export function windowBounds(window: DateWindow, now = new Date()): [string | null, string | null] {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const monday = addDays(today, -((today.getDay() + 6) % 7));
  const month = (offset: number): [string, string] => [
    iso(new Date(today.getFullYear(), today.getMonth() + offset, 1)),
    iso(new Date(today.getFullYear(), today.getMonth() + offset + 1, 0)),
  ];
  switch (window) {
    case "today": return [iso(today), iso(today)];
    case "tomorrow": return [iso(addDays(today, 1)), iso(addDays(today, 1))];
    case "yesterday": return [iso(addDays(today, -1)), iso(addDays(today, -1))];
    case "this-week": return [iso(monday), iso(addDays(monday, 6))];
    case "next-week": return [iso(addDays(monday, 7)), iso(addDays(monday, 13))];
    case "last-week": return [iso(addDays(monday, -7)), iso(addDays(monday, -1))];
    case "this-month": return month(0);
    case "next-month": return month(1);
    case "last-month": return month(-1);
    case "this-year": return [`${today.getFullYear()}-01-01`, `${today.getFullYear()}-12-31`];
    case "past": return [null, iso(addDays(today, -1))];
    case "future": return [iso(addDays(today, 1)), null];
    case "next-7-days": return [iso(today), iso(addDays(today, 7))];
    case "next-30-days": return [iso(today), iso(addDays(today, 30))];
    case "last-7-days": return [iso(addDays(today, -7)), iso(today)];
    case "last-30-days": return [iso(addDays(today, -30)), iso(today)];
  }
}

export function inWindow(value: unknown, window: DateWindow, now = new Date()): boolean {
  const day = typeof value === "string" ? value.slice(0, 10) : null;
  if (!day || !parseDate(day)) return false;
  const [from, to] = windowBounds(window, now);
  return (from === null || day >= from) && (to === null || day <= to);
}

const WEEKDAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

/** Reads a date out of loose text: "friday", "tomorrow", "3 Dec", "2026-12-01", "12/25". Returns the match too. */
export function findDate(text: string, now = new Date()): { date: string; match: string } | null {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const lower = text.toLowerCase();
  let m: RegExpExecArray | null;
  if ((m = /\b(\d{4})-(\d{2})-(\d{2})\b/.exec(lower))) return { date: m[0], match: m[0] };
  if ((m = /\b(today|tomorrow|yesterday)\b/.exec(lower))) {
    const n = m[1] === "today" ? 0 : m[1] === "tomorrow" ? 1 : -1;
    return { date: iso(addDays(today, n)), match: m[0] };
  }
  if ((m = /\b(?:(next|this|on)\s+)?(sunday|monday|tuesday|wednesday|thursday|friday|saturday)\b/.exec(lower))) {
    let ahead = (WEEKDAYS.indexOf(m[2]!) - today.getDay() + 7) % 7;
    if (ahead === 0 || m[1] === "next") ahead += 7;
    return { date: iso(addDays(today, ahead)), match: m[0] };
  }
  const mon = MONTHS.join("|");
  if ((m = new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?\\s+(${mon})[a-z]*(?:\\s+(\\d{4}))?\\b`).exec(lower)) ||
      (m = new RegExp(`\\b(${mon})[a-z]*\\s+(\\d{1,2})(?:st|nd|rd|th)?(?:,?\\s+(\\d{4}))?\\b`).exec(lower))) {
    const dayFirst = /^\d/.test(m[1]!);
    const day = Number(dayFirst ? m[1] : m[2]);
    const month = MONTHS.indexOf((dayFirst ? m[2]! : m[1]!).slice(0, 3));
    let year = m[3] ? Number(m[3]) : today.getFullYear();
    if (!m[3] && new Date(year, month, day) < addDays(today, -30)) year += 1;
    return { date: iso(new Date(year, month, day)), match: m[0] };
  }
  if ((m = /\bin\s+(\d{1,3})\s+(day|week|month)s?\b/.exec(lower))) {
    const n = Number(m[1]) * (m[2] === "day" ? 1 : m[2] === "week" ? 7 : 30);
    return { date: iso(addDays(today, n)), match: m[0] };
  }
  return null;
}
