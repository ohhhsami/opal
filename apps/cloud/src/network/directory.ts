// The public list. Keyword search over title, about and owner with SQLite FTS5, cut into shards by id so it can be
// large: each shard is its own object with its own database, a search asks every shard and merges by rank.
import { DIRECTORY_SHARDS, SITE_LIMITS, type SiteCard, type SiteList } from "@egg/schema";
import type { Sql } from "../store/sql.ts";

export function migrateDirectory(sql: Sql): void {
  sql.exec("CREATE TABLE IF NOT EXISTS listed (id TEXT PRIMARY KEY, title TEXT NOT NULL, about TEXT NOT NULL, owner TEXT NOT NULL, kind TEXT NOT NULL, together INTEGER NOT NULL, updated TEXT NOT NULL)");
  sql.exec("CREATE INDEX IF NOT EXISTS listed_updated ON listed (updated DESC, id)");
  // Added after the table was first made. Adding it where it is already there fails, which is fine.
  for (const column of ["thumb", "topics"]) { try { sql.exec(`ALTER TABLE listed ADD COLUMN ${column} TEXT NOT NULL DEFAULT ''`); } catch { /* there already */ } }
  sql.exec("CREATE VIRTUAL TABLE IF NOT EXISTS listed_words USING fts5(id UNINDEXED, title, about, owner, tokenize = 'unicode61 remove_diacritics 2', prefix = '2 3 4')");
}

type Row = { id: string; title: string; about: string; owner: string; kind: "site" | "document"; together: number; updated: string; thumb: string; topics: string };
const card = (r: Row): SiteCard => ({ id: r.id, title: r.title, about: r.about, owner: r.owner, kind: r.kind, together: !!r.together, updatedAt: r.updated, thumb: r.thumb ?? "", topics: r.topics ? r.topics.split("|") : [] });

export function list(sql: Sql, c: SiteCard): void {
  unlist(sql, c.id);
  const topics = c.topics ?? [];
  sql.exec("INSERT INTO listed (id, title, about, owner, kind, together, updated, thumb, topics) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)", c.id, c.title, c.about, c.owner, c.kind, c.together ? 1 : 0, c.updatedAt, c.thumb ?? "", topics.join("|"));
  // A thing is found by its topics as by the words under its title.
  sql.exec("INSERT INTO listed_words (id, title, about, owner) VALUES (?, ?, ?, ?)", c.id, c.title, [c.about, ...topics].filter(Boolean).join(" "), c.owner);
}

export function unlist(sql: Sql, id: string): void {
  sql.exec("DELETE FROM listed WHERE id = ?", id);
  sql.exec("DELETE FROM listed_words WHERE id = ?", id);
}

/** What the visitor typed, as an FTS5 query: every word must be there, each as the start of a word. Null when nothing to search. */
export function matchOf(q: string): string | null {
  const words = q.toLowerCase().match(/[\p{L}\p{N}]+/gu)?.slice(0, 8) ?? [];
  if (!words.length) return null;
  return words.map((w) => `"${w}"*`).join(" ");
}

/** One shard's best rows, with the score they are merged by. A title counts for more than the text under it. */
export type Scored = SiteCard & { score: number };
export function searchShard(sql: Sql, q: string, limit: number): Scored[] {
  const match = matchOf(q);
  if (!match) {
    return sql.exec<Row>("SELECT * FROM listed ORDER BY updated DESC, id LIMIT ?", limit).map((r) => ({ ...card(r), score: 0 }));
  }
  return sql.exec<Row & { score: number }>(
    "SELECT l.*, bm25(listed_words, 0, 8, 2, 4) AS score FROM listed_words w JOIN listed l ON l.id = w.id WHERE listed_words MATCH ? ORDER BY score, l.updated DESC LIMIT ?",
    match, limit,
  ).map((r) => ({ ...card(r), score: r.score }));
}

/** Every listed thing, oldest id first, a slice at a time: what the world is laid out from. */
export function everyListed(sql: Sql, after: string, limit: number): SiteCard[] {
  return sql.exec<Row>("SELECT * FROM listed WHERE id > ? ORDER BY id LIMIT ?", after, limit).map(card);
}

/** What one person has put online for everyone, newest first. */
export function listedBy(sql: Sql, owner: string, limit: number): Scored[] {
  return sql.exec<Row>("SELECT * FROM listed WHERE owner = ? ORDER BY updated DESC, id LIMIT ?", owner, limit).map((r) => ({ ...card(r), score: 0 }));
}

export const shardOf = (id: string): number => {
  let h = 0;
  for (let i = 0; i < id.length; i += 1) h = (h * 31 + id.charCodeAt(i)) >>> 0;
  return h % DIRECTORY_SHARDS;
};
export const shardName = (n: number): string => `list-${n}`;

/** Best first: lower score, then newer, then id, so two pages never disagree about the order. */
const before = (a: Scored, b: Scored): number => a.score - b.score || b.updatedAt.localeCompare(a.updatedAt) || a.id.localeCompare(b.id);

/**
 * Merges what the shards answered into one page. The cursor is how many rows the visitor has seen: each shard is
 * asked for that many plus a page, which is exact, and a visitor reads a few pages, not thousands.
 */
export function mergePage(shards: Scored[][], seen: number): SiteList {
  const all = shards.flat().sort(before);
  const page = all.slice(seen, seen + SITE_LIMITS.page);
  const sites = page.map(({ score: _score, ...c }) => c);
  return { sites, cursor: all.length > seen + SITE_LIMITS.page ? String(seen + SITE_LIMITS.page) : null };
}

export const seenOf = (cursor: string | null): number => Math.min(Math.max(Number.parseInt(cursor ?? "0", 10) || 0, 0), 2400);
