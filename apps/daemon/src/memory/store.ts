// Durable memories keep a stable subject across corrections and point back to the owner's evidence.
import type { DailyHandoff } from "@egg/schema";
import type { Db } from "../data/db.ts";

export const MEMORY_SCHEMA = `
CREATE TABLE IF NOT EXISTS daily_handoffs (
  thread TEXT PRIMARY KEY REFERENCES threads(id) ON DELETE CASCADE,
  previous TEXT NOT NULL REFERENCES threads(id) ON DELETE CASCADE, summary TEXT NOT NULL, cards TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS memories (
  id INTEGER PRIMARY KEY, subject TEXT NOT NULL UNIQUE, fact TEXT NOT NULL, thread TEXT NOT NULL REFERENCES threads(id) ON DELETE CASCADE,
  bubble TEXT NOT NULL, card TEXT, at TEXT NOT NULL);
CREATE VIRTUAL TABLE IF NOT EXISTS memory_search USING fts5(subject,fact,tokenize='trigram');
CREATE TRIGGER IF NOT EXISTS memory_added AFTER INSERT ON memories BEGIN
  INSERT INTO memory_search(rowid,subject,fact) VALUES(new.rowid,new.subject,new.fact); END;
CREATE TRIGGER IF NOT EXISTS memory_changed AFTER UPDATE ON memories BEGIN
  UPDATE memory_search SET subject=new.subject,fact=new.fact WHERE rowid=new.rowid; END;
CREATE TRIGGER IF NOT EXISTS memory_removed AFTER DELETE ON memories BEGIN
  DELETE FROM memory_search WHERE rowid=old.rowid; END;
`;

export function handoffFor(db: Db, thread: string): DailyHandoff | undefined {
  const row = db.get<{ previous: string; summary: string; cards: string }>("SELECT previous,summary,cards FROM daily_handoffs WHERE thread=?", thread);
  if (!row) return;
  const cards = (JSON.parse(row.cards) as string[]).flatMap(id => {
    const card = db.get<{ id: string; thread: string; title: string }>(`SELECT id,thread,coalesce(json_extract(json,'$.content.title'),json_extract(json,'$.content.question'),json_extract(json,'$.topic'),json_extract(json,'$.kind')) AS title FROM stage WHERE id=? AND kind='card'`, id);
    return card ? [card] : [];
  });
  return { previous: row.previous, summary: row.summary, cards };
}

export function handoffSummary(db: Db, thread: string): string | undefined {
  return db.get<{ summary: string }>("SELECT summary FROM daily_handoffs WHERE thread=?", thread)?.summary;
}

export function recall(db: Db, words: string) {
  const terms = words.slice(0, 2000).toLowerCase().match(/[\p{L}\p{N}]+/gu)?.slice(0, 16) ?? [];
  if (!terms.length) return [];
  const indexed = terms.filter(t => [...t].length >= 3);
  const from = indexed.length ? "memory_search JOIN memories m ON m.rowid=memory_search.rowid" : "memories m";
  const where = indexed.length ? "memory_search MATCH ?" : "instr(lower(m.subject || ' ' || m.fact), ?) > 0";
  return db.all<{ subject: string; fact: string; thread: string; bubble: string; card: string | null; cardThread: string | null; quote: string }>(
    `SELECT m.subject,m.fact,m.thread,m.bubble,c.id AS card,c.thread AS cardThread,substr(json_extract(b.json,'$.text'),1,1200) AS quote
    FROM ${from} JOIN stage b ON b.id=m.bubble LEFT JOIN stage c ON c.id=m.card
    WHERE ${where} ORDER BY ${indexed.length ? "rank," : ""} m.at DESC LIMIT 12`,
    indexed.length ? indexed.map(t => '"' + t + '"').join(" OR ") : terms.join(" "));
}
