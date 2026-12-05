// One search over pages and every place on them, records and their designs, websites, files, hatchlings and
// actions. Keyword search through SQLite's full-text index; what is in it is written by data/search-index.ts.
// Meaning search plugs in behind `Embedder` when a local embedding model is installed; keyword works alone.
import { places, placeNames, personalTerms, type Definition, type HitPlace, type SearchHit } from "@egg/schema";
import type { Db } from "./db.ts";

export type { SearchHit } from "@egg/schema";
export { indexDefinition, indexRecord } from "./search-index.ts";
export type Embedder = { dims: number; embed(texts: string[]): Promise<Float32Array[]> };

const ACTIONS: SearchHit[] = [
  { ref: "action:home", kind: "action", title: "Home" },
  { ref: "action:stage", kind: "action", title: "Talk to Opal" },
  { ref: "action:timeline", kind: "action", title: "Timeline" },
  { ref: "action:settings", kind: "action", title: "Settings" },
  { ref: "action:usage", kind: "action", title: "Usage" },
  { ref: "action:hands", kind: "action", title: "Hand pointing" },
];

/** A page or a hatchling first, then a way in (a tab, a section), then what is written there. */
const ORDER = "CASE kind WHEN 'page' THEN 0 WHEN 'hatchling' THEN 1 WHEN 'place' THEN CASE WHEN text = '' THEN 2 ELSE 4 END WHEN 'file' THEN 5 ELSE 3 END";
/** No one thing fills the list: a long page or file shows its best places, and the rest is left for other things. */
const PER_HOME = 2;

export type Found = { ref: string; kind: SearchHit["kind"]; collection: string | null; title: string; snip: string; home: string | null; place: string | null; crumb: string | null };

const ftsQuery = (text: string) => text.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean).map((t) => `"${t}"*`).join(" ");

/** Where a kept file is shown: a File block on a page, else a record that holds it, else the file by itself. */
function holderOf(db: Db, def: Definition | undefined, id: string): HitPlace {
  for (const p of Object.values(def?.pages ?? {})) { const c = p.components.find((x) => x.component === "File" && x.file === id); if (c) return { page: p.id, block: c.id }; }
  const record = /^[A-Za-z0-9_]+$/.test(id) ? db.get<{ id: string }>("SELECT id FROM records WHERE deleted_at IS NULL AND instr(data, ?) > 0 LIMIT 1", `"${id}"`) : undefined;
  return record ? { record: record.id } : { doc: id };
}

/** A row of the index as the hit the page opens. */
export function hitOf(db: Db, def: Definition | undefined, r: Found): SearchHit {
  let at: HitPlace | undefined;
  try { at = r.place ? (JSON.parse(r.place) as HitPlace) : undefined; } catch { /* a row without a place opens its home */ }
  if (r.kind === "file" && at?.doc) at = holderOf(db, def, at.doc);
  const snip = (r.snip ?? "").replace(/\s+/g, " ").trim();
  return { ref: r.ref, kind: r.kind, collection: r.collection ?? undefined, title: r.title, snippet: snip && snip !== r.title && !r.title.startsWith(snip.replace(/…$/, "")) ? snip : undefined, crumb: r.crumb ?? undefined, at };
}

export function search(db: Db, text: string, limit = 20, def?: Definition): SearchHit[] {
  const q = ftsQuery(text);
  const needle = text.trim().toLowerCase();
  if (!q) return ACTIONS;
  const cols = "ref, kind, collection, title, home, place, crumb";
  const rows = db.all<Found>(
    `SELECT ${cols}, snippet(search, 4, '', '', '…', 10) AS snip FROM search WHERE search MATCH ?
     ORDER BY bm25(search, 0.0, 0.0, 0.0, 6.0, 1.0, 0.0, 0.0, 0.0, 0.0), ${ORDER} LIMIT ?`, q, limit * 4);
  // The index matches from the start of a word. Letters from the middle of one ("alth" in Health) are found by a plain look.
  if (rows.length < limit && needle.length >= 2) {
    const like = `%${needle.replace(/[\\%_]/g, "\\$&")}%`;
    rows.push(...db.all<Found>(
      `SELECT ${cols}, substr(text, max(1, instr(lower(text), ?) - 24), 72) AS snip FROM search WHERE lower(title) LIKE ? ESCAPE '\\' OR lower(text) LIKE ? ESCAPE '\\'
       ORDER BY CASE WHEN lower(title) LIKE ? ESCAPE '\\' THEN 0 ELSE 1 END, ${ORDER} LIMIT ?`, needle, like, like, like, limit * 2));
  }
  const hits: SearchHit[] = [];
  const perHome = new Map<string, number>();
  const taken = new Set<string>();
  for (const r of rows) {
    if (hits.length >= limit) break;
    if (taken.has(r.ref)) continue;
    const home = r.home ?? r.ref;
    const n = perHome.get(home) ?? 0;
    if (n >= PER_HOME) continue;
    taken.add(r.ref);
    perHome.set(home, n + 1);
    hits.push(hitOf(db, def, r));
  }
  const personal = places.filter(place => [placeNames[place].toLowerCase(), ...personalTerms[place]].some(term =>
    term === needle || (needle.length >= 3 && term.startsWith(needle)))).map(place =>
    ({ ref: "action:" + place, kind: "action" as const, title: placeNames[place] }));
  return [...personal, ...hits, ...ACTIONS.filter(a => a.title.toLowerCase().includes(needle))].slice(0, limit);
}

/** Merges keyword and meaning results by reciprocal rank. */
export function mergeByRank(a: SearchHit[], b: SearchHit[], limit = 20): SearchHit[] {
  const score = new Map<string, { hit: SearchHit; s: number }>();
  for (const list of [a, b]) list.forEach((hit, i) => { const e = score.get(hit.ref) ?? { hit, s: 0 }; e.s += 1 / (60 + i); score.set(hit.ref, e); });
  return [...score.values()].sort((x, y) => y.s - x.s).slice(0, limit).map((e) => e.hit);
}
