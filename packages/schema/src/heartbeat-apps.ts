// Only these provider destinations can be opened by a heartbeat card.
export function heartbeatAppUrl(value: string): boolean {
  return /^https:\/\/mail\.google\.com\/mail\/u\/0\/#inbox\/[a-f0-9]{1,64}$/i.test(value)
    || /^https:\/\/calendar\.google\.com\/calendar\/event\?eid=[\w=-]{1,1000}$/.test(value)
    || /^https:\/\/github\.com\/[\w-]+\/(?!\.{1,2}\/)[\w.-]+\/(?:pull|issues)\/\d+$/.test(value)
    || /^https:\/\/linear\.app\/[\w-]+\/issue\/[a-z][\w]*-\d+$/i.test(value);
}

type Row = Record<string, unknown>;
const object = (value: unknown): Row => value && typeof value === "object" && !Array.isArray(value) ? value as Row : {};
const text = (value: unknown, size = 200) => typeof value === "string" ? value.slice(0, size) : undefined;

export function heartbeatRows(value: unknown, field: string, depth = 0): Row[] {
  if (Array.isArray(value)) return value.slice(0, 8).map(object);
  if (depth >= 4) return [];
  const parent = object(value);
  for (const key of [field, "response_data", "data", "event_data"]) {
    if (parent[key] === undefined) continue;
    const result = heartbeatRows(parent[key], field, depth + 1);
    if (result.length) return result;
  }
  return [];
}

// Compact the requested metadata before the worker's general action-result limit.
// Repository records, message bodies and private event descriptions stay out of the response.
export function compactHeartbeatRead(action: string, data: string): string {
  const fields: Record<string, string> = {
    GMAIL_FETCH_EMAILS: "messages", GOOGLECALENDAR_EVENTS_LIST: "items", GITHUB_LIST_NOTIFICATIONS: "notifications",
    "github.list_notifications": "notifications", "linear.list_issues": "issues",
  };
  const field = fields[action];
  if (!field) return data;
  const result = heartbeatRows(JSON.parse(data), field).map(r => {
    if (field === "issues") return {
      title: text(r.title), identifier: text(r.identifier, 50), url: text(r.url, 600),
      priority: typeof r.priority === "number" ? r.priority : typeof object(r.priority).value === "number" ? object(r.priority).value : undefined,
      dueDate: text(r.dueDate, 10), completedAt: text(r.completedAt), canceledAt: text(r.canceledAt),
    };
    if (field === "messages") return {
      subject: text(r.subject), sender: text(r.sender), labelIds: Array.isArray(r.labelIds) ? r.labelIds.filter(
        (x: unknown) => x === "INBOX" || x === "UNREAD" || x === "STARRED" || x === "IMPORTANT") : undefined,
      messageTimestamp: text(r.messageTimestamp), threadId: text(r.threadId), messageId: text(r.messageId),
    };
    if (field === "items") {
      const start = object(r.start);
      return { summary: text(r.summary), start: { dateTime: text(start.dateTime), date: text(start.date) }, status: text(r.status), htmlLink: text(r.htmlLink, 1200) };
    }
    const subject = object(r.subject);
    return { unread: r.unread === true, reason: text(r.reason), subject: { title: text(subject.title), url: text(subject.url, 512) } };
  });
  return JSON.stringify({ [field]: result });
}
