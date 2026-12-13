// Bounded, metadata-only reads. Each fact opens a validated provider destination.
// App-supplied strings only ever become display text, never a helper's task or a model prompt.
import { heartbeatAppUrl, heartbeatRows } from "@egg/schema";

export const appNames = { gmail: "Gmail", googlecalendar: "Google Calendar", github: "GitHub" } as const;
export type BeatApp = keyof typeof appNames;
const DAY = 86_400_000;
const LIMIT = 8;

export function appRead(app: BeatApp, now: Date) {
  switch (app) {
    case "gmail": return { action: "GMAIL_FETCH_EMAILS", search: "fetch emails", args: {
      query: "newer_than:1d", label_ids: ["INBOX", "UNREAD"], max_results: LIMIT, include_payload: false, verbose: false,
    } };
    case "googlecalendar": return { action: "GOOGLECALENDAR_EVENTS_LIST", search: "list events", args: {
      calendarId: "primary", timeMin: now.toISOString(), timeMax: new Date(+now + DAY).toISOString(),
      singleEvents: true, orderBy: "startTime", maxResults: LIMIT, fields: "items(id,summary,start,status,htmlLink)",
    } };
    case "github": return { action: "GITHUB_LIST_NOTIFICATIONS", search: "list notifications", args: {
      all: false, participating: true, per_page: LIMIT, since: new Date(+now - DAY).toISOString(),
    } };
  }
}

type Row = Record<string, unknown>;
const object = (value: unknown): Row => value && typeof value === "object" && !Array.isArray(value) ? value as Row : {};
const line = (value: unknown, limit = 120) => typeof value === "string" ? value.replace(/[\p{Cc}\p{Cf}\s]+/gu, " ").trim().slice(0, limit) : "";
export type AppFact = { title: string; detail: string; url: string; score: number };

function calendarLink(link: unknown): string {
  if (typeof link !== "string") return "";
  try {
    const url = new URL(link);
    if (!["https://calendar.google.com", "https://www.google.com"].includes(url.origin) || url.pathname !== "/calendar/event") return "";
    return "https://calendar.google.com/calendar/event?eid=" + (url.searchParams.get("eid") ?? "");
  } catch { return ""; }
}

function fact(app: BeatApp, row: Row, now: Date): AppFact | undefined {
  if (app === "gmail") {
    const labels = Array.isArray(row.labelIds) ? row.labelIds : [];
    if (labels.length && (!labels.includes("INBOX") || !labels.includes("UNREAD"))) return;
    const when = Date.parse(line(row.messageTimestamp));
    if (Number.isFinite(when) && (when > +now || when <= +now - DAY)) return;
    const subject = line(row.subject);
    if (!subject) return;
    return { title: "Unread Gmail message", detail: [line(row.sender, 68), subject].filter(Boolean).join(" · "),
      url: "https://mail.google.com/mail/u/0/#inbox/" + line(row.threadId || row.messageId),
      score: labels.includes("STARRED") ? 4 : labels.includes("IMPORTANT") ? 3 : 0 };
  }
  if (app === "googlecalendar") {
    const start = object(row.start);
    const allDay = !start.dateTime && typeof start.date === "string";
    const raw = line(start.dateTime ?? start.date);
    const time = +new Date(allDay ? raw + "T00:00:00" : raw);
    const today = now.toDateString();
    if (!Number.isFinite(time) || row.status === "cancelled" || time > +now + DAY ||
      (allDay ? new Date(time).toDateString() !== today && time < +now : time < +now)) return;
    const title = line(row.summary);
    if (!title) return;
    const at = new Intl.DateTimeFormat(undefined, { weekday: "short", month: "short", day: "numeric",
      ...(allDay ? {} : { hour: "numeric", minute: "2-digit" }) }).format(time);
    return { title: "Upcoming calendar event", detail: title + " · " + at, url: calendarLink(row.htmlLink),
      score: !allDay && time <= +now + 3600_000 ? 5 : 0 };
  }
  const subject = object(row.subject);
  const reason = line(row.reason);
  const item = /^https:\/\/api\.github\.com\/repos\/([\w-]+)\/([\w.-]+)\/(issues|pulls)\/(\d+)$/.exec(line(subject.url, 512));
  if (row.unread === false || !item || !line(subject.title)) return;
  return { title: reason === "review_requested" ? "GitHub review requested" : "GitHub notification",
    detail: item[2] + " · " + line(subject.title),
    url: "https://github.com/" + item[1] + "/" + item[2] + "/" + (item[3] === "pulls" ? "pull" : "issues") + "/" + item[4],
    score: ["review_requested", "mention", "assign"].includes(reason) ? 4 : 0 };
}

const words = (text: string) => text.toLowerCase().normalize("NFKC").match(/[\p{L}\p{N}]+/gu) ?? [];
const topic = { gmail: "email", googlecalendar: "calendar", github: "code reviews" };

export function rankAppFact(item: AppFact, category: string, priorities: string[]): AppFact | undefined {
  if (!heartbeatAppUrl(item.url)) return;
  const tokens = new Set(words(item.detail));
  const matches = priorities.some(p => {
    const parts = words(p);
    return parts.length > 0 && parts.every(w => tokens.has(w));
  });
  // A broad category breaks ties; an interest in email alone does not raise every message.
  const score = item.score + (matches ? 3 : 0) + Number(priorities.some(p => p.toLowerCase() === category));
  return score >= 3 ? { ...item, score } : undefined;
}

export function appFacts(app: BeatApp, data: string, now: Date, priorities: string[]): AppFact[] {
  const fields = { gmail: "messages", googlecalendar: "items", github: "notifications" };
  const result: AppFact[] = [];
  for (const row of heartbeatRows(JSON.parse(data), fields[app])) {
    const item = fact(app, row, now);
    const ranked = item && rankAppFact(item, topic[app], priorities);
    if (ranked) result.push(ranked);
  }
  return result;
}
