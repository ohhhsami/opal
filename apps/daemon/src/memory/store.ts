// Durable memories keep a stable subject across corrections and point back to the owner's evidence (plan/17-conversation.md).
// A memory comes from a thread or a talk. Opal reads all of them; a helper reads those of its own work. The owner sees,
// edits and removes them under Settings, Memory.
import type { DailyHandoff } from "@egg/schema";
import type { Db } from "../data/db.ts";

const TABLE = `CREATE TABLE IF NOT EXISTS memories (
  id INTEGER PRIMARY KEY, subject TEXT NOT NULL UNIQUE, fact TEXT NOT NULL, thread TEXT NOT NULL,
  bubble TEXT, card TEXT, at TEXT NOT NULL, helper TEXT, by TEXT NOT NULL DEFAULT 'night');`;

export const MEMORY_SCHEMA = `
CREATE TABLE IF NOT EXISTS daily_handoffs (
  thread TEXT PRIMARY KEY REFERENCES threads(id) ON DELETE CASCADE,
  previous TEXT NOT NULL REFERENCES threads(id) ON DELETE CASCADE, summary TEXT NOT NULL, cards TEXT NOT NULL);
${TABLE}
CREATE INDEX IF NOT EXISTS memory_at ON memories(at);
CREATE VIRTUAL TABLE IF NOT EXISTS memory_search USING fts5(subject,fact,tokenize='trigram');
CREATE TRIGGER IF NOT EXISTS memory_added AFTER INSERT ON memories BEGIN
  INSERT INTO memory_search(rowid,subject,fact) VALUES(new.rowid,new.subject,new.fact); END;
CREATE TRIGGER IF NOT EXISTS memory_changed AFTER UPDATE ON memories BEGIN
  UPDATE memory_search SET subject=new.subject,fact=new.fact WHERE rowid=new.rowid; END;
CREATE TRIGGER IF NOT EXISTS memory_removed AFTER DELETE ON memories BEGIN
  DELETE FROM memory_search WHERE rowid=old.rowid; END;
CREATE TRIGGER IF NOT EXISTS memory_thread_gone AFTER DELETE ON threads BEGIN DELETE FROM memories WHERE thread=old.id; END;
CREATE TRIGGER IF NOT EXISTS memory_talk_gone AFTER DELETE ON talks BEGIN DELETE FROM memories WHERE thread=old.id; END;
`;

/** Opens the memory tables. The first shape tied a memory to a thread only; it is rebuilt so a talk and a word said now can hold one too. */
export function openMemories(db: Db): void {
  const cols = db.all<{ name: string }>("PRAGMA table_info(memories)");
  if (cols.length && !cols.some(c => c.name === "helper")) db.transaction(() => {
    db.exec("DROP TRIGGER IF EXISTS memory_thread_gone; DROP TRIGGER IF EXISTS memory_talk_gone;");
    db.exec(TABLE.replace("memories (", "memories_next ("));
    db.exec("INSERT INTO memories_next(id,subject,fact,thread,bubble,card,at) SELECT id,subject,fact,thread,bubble,card,at FROM memories; DROP TABLE memories; ALTER TABLE memories_next RENAME TO memories;");
  });
  db.exec(MEMORY_SCHEMA);
}

export type MemoryRow = { id: number; subject: string; fact: string; thread: string; bubble: string | null; card: string | null; at: string; helper: string | null; by: string };
export type MemoryInput = { subject: string; fact: string; thread: string; bubble?: string | null; card?: string | null; at?: string; helper?: string | null; by: "night" | "said" };

export const subjectKey = (subject: string) => subject.normalize("NFKC").trim().toLowerCase().replace(/\s+/g, " ");

/** Writes a fact under its subject. A newer one replaces an older one with the same subject; an older one is dropped. */
export function keep(db: Db, m: MemoryInput): void {
  db.run(`INSERT INTO memories(subject,fact,thread,bubble,card,at,helper,by) VALUES(?,?,?,?,?,?,?,?)
    ON CONFLICT(subject) DO UPDATE SET fact=excluded.fact,thread=excluded.thread,bubble=excluded.bubble,card=excluded.card,at=excluded.at,
      helper=excluded.helper,by=excluded.by WHERE excluded.at>=memories.at`,
  subjectKey(m.subject), m.fact.trim(), m.thread, m.bubble ?? null, m.card ?? null, m.at ?? new Date().toISOString(), m.helper ?? null, m.by);
}

/** The owner's correction: it stands until something newer is said. */
export function edit(db: Db, id: number, change: { subject?: string; fact?: string }): MemoryRow | undefined {
  const now = db.get<MemoryRow>("SELECT * FROM memories WHERE id=?", id);
  if (!now) return;
  const subject = change.subject === undefined ? now.subject : subjectKey(change.subject);
  if (db.get("SELECT 1 FROM memories WHERE subject=? AND id!=?", subject, id)) throw new Error("That subject is taken");
  db.run("UPDATE memories SET subject=?,fact=?,at=? WHERE id=?", subject, change.fact?.trim() ?? now.fact, new Date().toISOString(), id);
  return db.get<MemoryRow>("SELECT * FROM memories WHERE id=?", id);
}

export function forget(db: Db, id: number): boolean { return db.run("DELETE FROM memories WHERE id=?", id).changes > 0; }

// Words to an FTS query: three letters or more go through the trigram index, shorter ones are looked for as they are.
function matching(words: string): { from: string; where: string; params: string[]; ranked: boolean } | undefined {
  const terms = words.slice(0, 2000).toLowerCase().match(/[\p{L}\p{N}]+/gu)?.slice(0, 16) ?? [];
  if (!terms.length) return;
  const indexed = terms.filter(t => [...t].length >= 3);
  return indexed.length
    ? { from: "memory_search JOIN memories m ON m.rowid=memory_search.rowid", where: "memory_search MATCH ?", params: [indexed.map(t => '"' + t + '"').join(" OR ")], ranked: true }
    : { from: "memories m", where: "instr(lower(m.subject || ' ' || m.fact), ?) > 0", params: [terms.join(" ")], ranked: false };
}

/** What a helper may recall: facts it kept, and facts from the conversations it is in or was handed work in. */
const HELPER_SCOPE = `(m.helper=? OR m.thread IN (SELECT t.id FROM talks t, json_each(t.members) j WHERE j.value=?)
  OR m.thread IN (SELECT thread FROM requests WHERE hatchling=?))`;

/** The newest first, or the best matches for words. Facts whose source message was removed are gone with it. */
export function list(db: Db, words = "", limit = 200): MemoryRow[] {
  const m = matching(words);
  const cap = Math.max(1, Math.min(limit, 500));
  if (!m) return db.all<MemoryRow>("SELECT m.* FROM memories m LEFT JOIN stage b ON b.id=m.bubble WHERE (m.bubble IS NULL OR b.id IS NOT NULL) ORDER BY m.at DESC,m.id DESC LIMIT ?", cap);
  return db.all<MemoryRow>(`SELECT m.* FROM ${m.from} LEFT JOIN stage b ON b.id=m.bubble WHERE ${m.where} AND (m.bubble IS NULL OR b.id IS NOT NULL)
    ORDER BY ${m.ranked ? "rank," : ""} m.at DESC LIMIT ?`, ...m.params, cap);
}

/** Search by topic or part of a name, with the source message and card. `helper` limits it to that helper's work. */
export function recall(db: Db, words: string, helper?: string) {
  const m = matching(words);
  if (!m) return [];
  return db.all<{ subject: string; fact: string; thread: string; bubble: string | null; card: string | null; cardThread: string | null; quote: string | null }>(
    `SELECT m.subject,m.fact,m.thread,m.bubble,c.id AS card,c.thread AS cardThread,substr(json_extract(b.json,'$.text'),1,1200) AS quote
    FROM ${m.from} LEFT JOIN stage b ON b.id=m.bubble LEFT JOIN stage c ON c.id=m.card
    WHERE ${m.where} AND (m.bubble IS NULL OR b.id IS NOT NULL)${helper ? " AND " + HELPER_SCOPE : ""} ORDER BY ${m.ranked ? "rank," : ""} m.at DESC LIMIT 12`,
    ...m.params, ...(helper ? [helper, helper, helper] : []));
}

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
