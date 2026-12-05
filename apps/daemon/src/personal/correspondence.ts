// Exact source excerpts and explicit booking references. A holding line is correspondence only.
import type { PersonalRow } from "@egg/schema";
import type { Db } from "../data/db.ts";
import type { Message } from "./mail.ts";

type Obligation = "quote" | "refund" | "delivery" | "reply";
export type MailFact = {
  kind: "waiting" | "fulfilled" | "tasks" | "passes";
  obligation: Obligation;
  booking: string;
  excerpt: string;
  date?: string;
  code?: string;
};
const action: Record<Obligation, RegExp> = {
  quote: /\b(?:we(?:'ll| will) (?:send|provide)|we owe you|i(?:'ll| will) send) (?:you )?(?:a |the |your )?(?:repair )?quote\b/i,
  refund: /\b(?:we owe you|we(?:'ll| will) (?:issue|send|process)) (?:you )?(?:a |the |your )?refund\b/i,
  delivery: /\b(?:we(?:'ll| will) deliver|your delivery is (?:on the way|scheduled))\b/i,
  reply: /\b(?:we|i)(?:'ll| will) (?:reply|get back to you)\b/i,
};
const fulfilled: Record<Obligation, RegExp> = {
  quote: /\b(?:here(?:'s| is) (?:the|your) quote|your quote (?:is|comes to)|quote attached)\b/i,
  refund: /\b(?:we (?:have )?refunded|your refund (?:has been issued|was paid))\b/i,
  delivery: /\b(?:we (?:have )?delivered|your (?:parcel|delivery|order) (?:was|has been) delivered)\b/i,
  reply: /\b(?:in (?:reply|response) to your request|here is the answer you requested)\b/i,
};
const subjects = Object.keys(action) as Obligation[];
function promisedDate(excerpt: string, at: string) {
  const exact = excerpt.match(/\b\d{4}-\d\d-\d\d\b/)?.[0];
  if (exact) return exact;
  const days = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
  const name = excerpt.match(/\b(?:by|on|due) (Sunday|Monday|Tuesday|Wednesday|Thursday|Friday|Saturday)\b/i)?.[1];
  if (!name || !Number.isFinite(Date.parse(at))) return;
  const date = Temporal.Instant.from(at).toZonedDateTimeISO(Intl.DateTimeFormat().resolvedOptions().timeZone).toPlainDate();
  return date.add({ days: (days.indexOf(name.toLowerCase()) - date.dayOfWeek + 7) % 7 }).toString();
}
export function parseMail(m: Message): MailFact[] {
  const refs = [...m.text.matchAll(/\b(?:booking|reference|ref|order)\s*(?:no\.?\s*|[#:]\s*)?([A-Z0-9][A-Z0-9-]{2,39})\b/gi)]
    .map((a) => a[1])
    .filter((r) => /\d/.test(r));
  if (new Set(refs).size !== 1) return [];
  const booking = refs[0],
    out: MailFact[] = [];
  for (const excerpt of m.text
    .split(/(?<=[.!?])\s+|\n/)
    .map((t) => t.trim())
    .filter(Boolean)) {
    if (/\b(?:not|never|if|might|possibly|could be)\b/i.test(excerpt) || excerpt.includes("?")) continue;
    const date = promisedDate(excerpt, m.at);
    for (const obligation of subjects) {
      if (action[obligation].test(excerpt)) out.push({ kind: "waiting", obligation, booking, excerpt, date });
      if (fulfilled[obligation].test(excerpt)) out.push({ kind: "fulfilled", obligation, booking, excerpt });
    }
    if (/\bplease (?:approve|confirm|decide|sign|pay)\b/i.test(excerpt))
      out.push({ kind: "tasks", obligation: "reply", booking, excerpt, date });
    const code = excerpt.match(/\b(?:pickup|ticket|voucher) code (?:is\s+|:\s*)?([A-Z0-9-]{3,32})\b/i)?.[1];
    if (code) out.push({ kind: "passes", obligation: "delivery", booking, excerpt, code });
  }
  return out;
}
export function saveMailFacts(db: Db, m: Message) {
  for (const f of parseMail(m))
    db.run(
      "INSERT OR IGNORE INTO personal_mail_facts(message,kind,booking,obligation,json) VALUES(?,?,?,?,?)",
      m.id,
      f.kind,
      f.booking,
      f.obligation,
      JSON.stringify(f),
    );
}
export function mailRows(db: Db, rows: PersonalRow[]) {
  const source = db.all<Message & { json: string }>(
    `SELECT m.*,f.json FROM personal_mail_facts f JOIN personal_messages m ON m.id=f.message ORDER BY m.at,m.seq,m.id`,
  );
  const groups = new Map<string, PersonalRow>();
  for (const m of source) {
    const f = JSON.parse(m.json) as MailFact;
    const sourceRef = { kind: "thread" as const, id: m.thread };
    const identity = JSON.stringify([m.thread, f.booking, f.obligation]);
    const key = "mail:" + f.kind + ":" + (f.kind === "tasks" ? m.id : identity);
    const linked = rows.filter(
      (r) => r.mail?.contact === m.contact && r.mail?.booking === f.booking && r.mail?.obligation === f.obligation,
    );
    for (const r of linked) {
      r.thread = m.thread;
      if (!r.evidence.some((e) => e.id === m.thread)) r.evidence.push(sourceRef);
    }
    if (f.kind === "fulfilled") {
      groups.delete("mail:waiting:" + identity);
      for (const r of linked) if (r.kind === "waiting" && (!r.mail?.since || r.mail.since <= m.at)) r.fulfilled = true;
      continue;
    }
    if (linked.some((r) => r.kind === f.kind)) continue;
    if (db.get("SELECT 1 FROM personal_state WHERE key=? AND facet IN ('hidden','done')", key)) continue;
    groups.set(key, {
      key,
      kind: f.kind,
      title: f.kind === "waiting" ? m.sender + " · " + f.obligation : f.kind === "passes" ? m.sender + " · pickup pass" : f.excerpt,
      context: m.sender,
      party: m.sender,
      date: f.date,
      source: sourceRef,
      revision: m.id,
      thread: m.thread,
      evidence: [sourceRef],
      code: f.code,
      canComplete: f.kind === "tasks",
    });
  }
  return [...rows.filter((r) => !r.fulfilled), ...groups.values()];
}
