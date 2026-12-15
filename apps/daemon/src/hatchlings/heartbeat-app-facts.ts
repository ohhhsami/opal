// Bounded, metadata-only reads. Each fact opens a validated provider destination.
// App-supplied strings only ever become display text, never a helper's task or a model prompt.
import { heartbeatAppUrl, heartbeatRows } from "@egg/schema";

type Row = Record<string, unknown>;
const object = (value: unknown): Row => value && typeof value === "object" && !Array.isArray(value) ? value as Row : {};
const line = (value: unknown, limit = 120) => typeof value === "string" ? value.replace(/[\p{Cc}\p{Cf}\s]+/gu, " ").trim().slice(0, limit) : "";
export type AppFact = { title: string; detail: string; url: string; score: number };

function fact(row: Row): AppFact | undefined {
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

export function githubFacts(data: string, priorities: string[]): AppFact[] {
  const result: AppFact[] = [];
  for (const row of heartbeatRows(JSON.parse(data), "notifications")) {
    const item = fact(row);
    const ranked = item && rankAppFact(item, "code reviews", priorities);
    if (ranked) result.push(ranked);
  }
  return result;
}
