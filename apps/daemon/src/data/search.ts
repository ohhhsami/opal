// One search over pages, records, hatchlings and actions. Keyword search through SQLite's full-text index.
// Meaning search plugs in behind `Embedder` when a local embedding model is installed; keyword works alone.
import { type Collection, type Definition, display, type EggRecord, valueOf, visibleFields } from "@egg/schema";
import type { Db } from "./db.ts";

export type SearchHit = { ref: string; kind: "record" | "page" | "hatchling" | "action" | "collection"; collection?: string; title: string; snippet?: string };
export type Embedder = { dims: number; embed(texts: string[]): Promise<Float32Array[]> };

const ACTIONS: SearchHit[] = [
  { ref: "action:home", kind: "action", title: "Home" },
  { ref: "action:stage", kind: "action", title: "Talk to the hatchling" },
  { ref: "action:timeline", kind: "action", title: "Timeline" },
  { ref: "action:growth", kind: "action", title: "Growth" },
  { ref: "action:settings", kind: "action", title: "Settings" },
  { ref: "action:usage", kind: "action", title: "Usage" },
  { ref: "action:hands", kind: "action", title: "Hand pointing" },
];

export function indexRecord(db: Db, record: EggRecord, collection: Collection | undefined): void {
  db.run("DELETE FROM search WHERE ref = ?", record.id);
  if (!collection || record.deletedAt) return;
  const title = collection.fields.find((f) => f.id === collection.title);
  const text = visibleFields(collection).filter((f) => f.type !== "relation").map((f) => display(valueOf(record, f, collection), f)).filter(Boolean).join(" · ");
  db.run("INSERT INTO search (ref, kind, collection, title, text) VALUES (?, 'record', ?, ?, ?)", record.id, collection.id, title ? display(valueOf(record, title, collection), title) : record.id, text);
}

/** Pages, collections and hatchlings are re-indexed whenever the definition reloads. */
export function indexDefinition(db: Db, def: Definition): void {
  db.run("DELETE FROM search WHERE kind != 'record'");
  for (const p of Object.values(def.pages)) db.run("INSERT INTO search (ref, kind, collection, title, text) VALUES (?, 'page', NULL, ?, ?)", p.id, p.title, p.module ?? "");
  for (const c of Object.values(def.collections)) db.run("INSERT INTO search (ref, kind, collection, title, text) VALUES (?, 'collection', ?, ?, ?)", c.id, c.id, c.name, c.fields.map((f) => f.name).join(" "));
  for (const h of Object.values(def.hatchlings)) db.run("INSERT INTO search (ref, kind, collection, title, text) VALUES (?, 'hatchling', NULL, ?, ?)", h.id, h.name ?? h.kind, h.job);
}

const ftsQuery = (text: string) => text.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean).map((t) => `"${t}"*`).join(" ");

export function search(db: Db, text: string, limit = 20): SearchHit[] {
  const q = ftsQuery(text);
  const needle = text.trim().toLowerCase();
  if (!q) return ACTIONS;
  const rows = db.all<{ ref: string; kind: SearchHit["kind"]; collection: string | null; title: string; snip: string }>(
    `SELECT ref, kind, collection, title, snippet(search, 4, '', '', '…', 8) AS snip FROM search WHERE search MATCH ?
     ORDER BY bm25(search, 0, 0, 0, 6.0, 1.0), CASE kind WHEN 'page' THEN 0 WHEN 'hatchling' THEN 1 ELSE 2 END LIMIT ?`, q, limit);
  const hit = (r: (typeof rows)[number]): SearchHit => ({ ref: r.ref, kind: r.kind, collection: r.collection ?? undefined, title: r.title, snippet: r.snip && r.snip !== r.title ? r.snip : undefined });
  const hits = rows.map(hit);
  // The index matches from the start of a word. Letters from the middle of one ("alth" in Health) are found by a plain look.
  if (hits.length < limit && needle.length >= 2) {
    const like = `%${needle.replace(/[\\%_]/g, "\\$&")}%`;
    const more = db.all<(typeof rows)[number]>(
      `SELECT ref, kind, collection, title, substr(text, 1, 60) AS snip FROM search WHERE lower(title) LIKE ? ESCAPE '\\' OR lower(text) LIKE ? ESCAPE '\\'
       ORDER BY CASE WHEN lower(title) LIKE ? ESCAPE '\\' THEN 0 ELSE 1 END, CASE kind WHEN 'page' THEN 0 WHEN 'hatchling' THEN 1 ELSE 2 END LIMIT ?`, like, like, like, limit);
    for (const r of more) if (!hits.some((h) => h.ref === r.ref)) hits.push(hit(r));
  }
  return [...hits, ...ACTIONS.filter((a) => a.title.toLowerCase().includes(needle))].slice(0, limit);
}

/** Merges keyword and meaning results by reciprocal rank. */
export function mergeByRank(a: SearchHit[], b: SearchHit[], limit = 20): SearchHit[] {
  const score = new Map<string, { hit: SearchHit; s: number }>();
  for (const list of [a, b]) list.forEach((hit, i) => { const e = score.get(hit.ref) ?? { hit, s: 0 }; e.s += 1 / (60 + i); score.set(hit.ref, e); });
  return [...score.values()].sort((x, y) => y.s - x.s).slice(0, limit).map((e) => e.hit);
}
