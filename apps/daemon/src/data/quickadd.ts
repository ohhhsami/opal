// One line is enough. A typed or spoken line is sorted into fields in code: dates, amounts, options and people
// already named are picked out, and what remains is the title.
import { type Collection, type EggRecord, type Field, findDate, NUMERIC, toText, visibleFields } from "@egg/schema";

const MONEY = /(?:[$€£]|\b(?:usd|sgd|eur|gbp)\s?)(\d[\d,]*(?:\.\d+)?)(k)?\b|\b(\d[\d,]*(?:\.\d+)?)(k)?\s?(?:dollars?|bucks|usd|sgd|eur|euros?|gbp|pounds?)\b/i;
const NUMBER = /(?<![\w.])(\d[\d,]*(?:\.\d+)?)(k)?(?![\w.])/i;

const num = (digits: string, k?: string) => Number.parseFloat(digits.replace(/,/g, "")) * (k ? 1000 : 1);
const cut = (line: string, match: string) => line.replace(match, " ");

export function parseLine(line: string, collection: Collection, only: string[] | undefined, known: EggRecord[] = [], now = new Date()): Record<string, unknown> {
  const fields = visibleFields(collection).filter((f) => f.id === collection.title || !only || only.includes(f.id));
  const data: Record<string, unknown> = {};
  let rest = ` ${line.trim()} `;

  for (const f of fields.filter((f) => f.type === "select" || f.type === "multi-select")) {
    const hits = (f.options ?? []).filter((o) => new RegExp(`(?<![\\p{L}\\p{N}])${o.name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![\\p{L}\\p{N}])`, "iu").test(rest)).sort((a, b) => b.name.length - a.name.length);
    if (!hits.length) continue;
    const taken = f.type === "select" ? hits.slice(0, 1) : hits;
    data[f.id] = f.type === "select" ? taken[0]!.id : taken.map((o) => o.id);
    for (const o of taken) rest = rest.replace(new RegExp(o.name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i"), " ");
  }
  for (const f of fields.filter((f) => f.type === "date")) {
    const found = findDate(rest, now);
    if (!found) break;
    data[f.id] = found.date;
    rest = rest.replace(new RegExp(`(?:\\b(?:on|due|by|at)\\s+)?${found.match.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`, "i"), " ");
  }
  for (const f of fields.filter((f) => f.type === "money")) {
    const m = MONEY.exec(rest);
    if (!m) break;
    data[f.id] = num(m[1] ?? m[3]!, m[2] ?? m[4]);
    rest = cut(rest, m[0]);
  }
  for (const f of fields.filter((f) => f.type === "email")) { const m = /\S+@\S+\.\S+/.exec(rest); if (m) { data[f.id] = m[0]; rest = cut(rest, m[0]); } }
  for (const f of fields.filter((f) => f.type === "url")) { const m = /https?:\/\/\S+/.exec(rest); if (m) { data[f.id] = m[0]; rest = cut(rest, m[0]); } }
  for (const f of fields.filter((f) => f.type === "phone")) { const m = /\+?\d[\d\s-]{6,}\d/.exec(rest); if (m) { data[f.id] = m[0].trim(); rest = cut(rest, m[0]); } }
  for (const f of fields.filter((f) => NUMERIC.includes(f.type) && f.type !== "money" && data[f.id] === undefined)) {
    const m = NUMBER.exec(rest);
    if (!m) break;
    data[f.id] = num(m[1]!, m[2]);
    rest = cut(rest, m[0]);
  }
  // People and relations already in the egg are recognised by name. Never ask twice.
  for (const f of fields.filter((f) => f.type === "person")) {
    const names = [...new Set(known.map((r) => toText(r.data[f.id])).filter(Boolean))].sort((a, b) => b.length - a.length);
    const hit = names.find((n) => rest.toLowerCase().includes(n.toLowerCase())) ?? /\bwith\s+([A-Z][\p{L}]+(?:\s[A-Z][\p{L}]+)?)/u.exec(rest)?.[1];
    if (hit) { data[f.id] = hit; if (f.id !== collection.title) rest = rest.replace(new RegExp(`(?:\\bwith\\s+)?${hit}`, "i"), " "); }
  }
  const title = fields.find((f: Field) => f.id === collection.title);
  const text = rest.replace(/\s+/g, " ").replace(/^[\s,;:-]+|[\s,;:-]+$/g, "").replace(/\s+(for|on|at|by|due|with)$/i, "").replace(/\s*,\s*$/, "");
  if (title && data[title.id] === undefined && text) data[title.id] = title.type === "text" || title.type === "person" ? text : text;
  return data;
}

/** Resolves relation fields by matching the remaining words against the titles of related records. */
export function matchRelations(line: string, collection: Collection, titles: (collectionId: string) => { id: string; title: string }[]): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  const lower = line.toLowerCase();
  for (const f of visibleFields(collection).filter((f) => f.type === "relation" && f.to)) {
    const hit = titles(f.to!).filter((t) => t.title && lower.includes(t.title.toLowerCase())).sort((a, b) => b.title.length - a.title.length)[0];
    if (hit) out[f.id] = [hit.id];
  }
  return out;
}
