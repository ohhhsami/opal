// Model limits (plan/05-agent-runtime.md, "Limits"). A subscription's limit is learned when it is met: Claude says so
// in its stream (rate_limit_event) and in its error, Codex in its error or its reply. Each is kept until it resets, for a whole
// vendor or one line of models (opus, fable, sol), and every run checks them before it picks a model.
import { lineOf, vendorOf } from "./models.ts";

type Db = { meta(key: string): string | undefined; setMeta(key: string, value: string): void; all<T>(sql: string, ...args: unknown[]): T[] };

/** A limit met: `scope` is a vendor (claude, openai) or a line of models (opus). `until` is when it resets. */
export type Limit = { scope: string; until: string };

/** How long a limit with no reset time is believed. Then a run tries again, and learns it again if it still holds. */
const UNKNOWN_MS = 60 * 60_000;

const MONTHS = "jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec";
/**
 * When a limit resets, from its words: "resets 5pm", "resets Dec 6 at 4am", "try again in 3 hours",
 * "try again at Dec 12th, 2026 12:31 PM". Null when unclear.
 */
export function resetOf(text: string, now = new Date()): Date | null {
  const inN = /try again in (\d+)\s*(minute|hour|day)s?/i.exec(text);
  if (inN) return new Date(now.getTime() + Number(inN[1]) * { minute: 60_000, hour: 3_600_000, day: 86_400_000 }[inN[2]!.toLowerCase() as "minute"]);
  const on = new RegExp(`try again at\\s+(?:(${MONTHS})[a-z]*\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?,?\\s+(?:(\\d{4}),?\\s+)?)?(\\d{1,2})(?::(\\d{2}))?\\s*(am|pm)`, "i").exec(text);
  if (on) {
    const at = new Date(now);
    if (on[3]) at.setFullYear(Number(on[3]));
    if (on[1]) at.setMonth(MONTHS.split("|").indexOf(on[1].toLowerCase()), Number(on[2]));
    at.setHours(Number(on[4]) % 12 + (on[6]!.toLowerCase() === "pm" ? 12 : 0), Number(on[5] ?? 0), 0, 0);
    if (at <= now && !on[1]) at.setDate(at.getDate() + 1);
    if (at <= now && !on[3]) at.setFullYear(at.getFullYear() + 1);
    return at;
  }
  const r = new RegExp(`resets\\s+(?:(${MONTHS})[a-z]*\\s+(\\d{1,2})(?:,?\\s+(?:at\\s+)?)?)?(\\d{1,2})(?::(\\d{2}))?\\s*(am|pm)`, "i").exec(text);
  if (!r) return null;
  const hour = Number(r[3]) % 12 + (r[5]!.toLowerCase() === "pm" ? 12 : 0);
  const at = new Date(now);
  if (r[1]) at.setMonth(MONTHS.split("|").indexOf(r[1].toLowerCase().slice(0, 3)), Number(r[2]));
  at.setHours(hour, Number(r[4] ?? 0), 0, 0);
  if (at <= now) at.setDate(at.getDate() + (r[1] ? 0 : 1));
  if (at <= now) at.setFullYear(at.getFullYear() + 1);
  return at;
}

const CLAUDE = /hit your (?:([\w.-]+) )?limit/i;
const OPENAI = /usage[_ ]limit|rate[_ ]limit|quota|insufficient_quota|limit reached/i;

/** A reply that is the agent saying its limit is met, when the error beside it says nothing. */
export const saysLimit = (reply: string) => CLAUDE.test(reply);

/** The limit an error says was met by `model`, or null when it is about something else. */
export function limitOf(error: string | undefined, model: string | null | undefined, now = new Date()): Limit | null {
  const e = error ?? "";
  const vendor = vendorOf(model);
  const claude = CLAUDE.exec(e);
  if (!claude && !OPENAI.test(e)) return null;
  const named = lineOf(claude?.[1]);
  const scope = named ?? vendor ?? "claude";
  const until = resetOf(e, now) ?? new Date(now.getTime() + UNKNOWN_MS);
  return { scope, until: until.toISOString() };
}

/** Claude's own word that a window is used up: the whole plan, or one line of models. */
export function limitOfEvent(info: { status?: string; resetsAt?: number; rateLimitType?: string } | undefined, now = new Date()): Limit | null {
  if (info?.status !== "rejected") return null;
  const line = /seven_day_(opus|sonnet)/.exec(info.rateLimitType ?? "")?.[1];
  const until = info.resetsAt ? new Date(info.resetsAt < 1e12 ? info.resetsAt * 1000 : info.resetsAt) : new Date(now.getTime() + UNKNOWN_MS);
  return { scope: line ?? "claude", until: until.toISOString() };
}

export class Limits {
  private db: Db;
  private now: () => Date;
  constructor(db: Db, now = () => new Date()) { this.db = db; this.now = now; }

  met(limit: Limit): void { this.db.setMeta(`limit:${limit.scope}`, limit.until); }

  /** When the limit holding this model resets, or null when nothing holds it. */
  until(model: string | null | undefined): string | null {
    const at = [vendorOf(model), lineOf(model)].flatMap((scope) => (scope ? [this.db.meta(`limit:${scope}`)] : [])).filter((u): u is string => !!u && new Date(u) > this.now());
    return at.sort().at(-1) ?? null;
  }

  /** Every limit that still holds. */
  list(): Limit[] {
    return this.db.all<{ key: string; value: string }>("SELECT key, value FROM meta WHERE key LIKE 'limit:%'")
      .map((r) => ({ scope: r.key.slice(6), until: r.value })).filter((l) => new Date(l.until) > this.now());
  }
}
