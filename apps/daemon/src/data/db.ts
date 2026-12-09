// SQLite through Node's built-in driver, behind a thin wrapper so the driver can be swapped.
import { PERSONAL_SCHEMA } from "../personal/tables.ts";
import { openMemories } from "../memory/store.ts";
import * as sqlite from "node:sqlite";

type Row = Record<string, unknown>;
type Param = string | number | bigint | null | Uint8Array;

const SCHEMA = `
CREATE TABLE IF NOT EXISTS records (id TEXT PRIMARY KEY, collection TEXT NOT NULL, data TEXT NOT NULL DEFAULT '{}', body TEXT,
  created_at TEXT NOT NULL, updated_at TEXT NOT NULL, created_by TEXT NOT NULL, deleted_at TEXT);
CREATE INDEX IF NOT EXISTS records_collection ON records(collection, deleted_at);
CREATE TABLE IF NOT EXISTS links (from_id TEXT NOT NULL, field TEXT NOT NULL, to_id TEXT NOT NULL, position INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (from_id, field, to_id));
CREATE INDEX IF NOT EXISTS links_to ON links(to_id);
CREATE TABLE IF NOT EXISTS batches (id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT NOT NULL, actor TEXT NOT NULL, run TEXT, reason TEXT, summary TEXT, undone INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS journal (seq INTEGER PRIMARY KEY AUTOINCREMENT, batch INTEGER NOT NULL, at TEXT NOT NULL, actor TEXT NOT NULL, run TEXT,
  kind TEXT NOT NULL, target TEXT NOT NULL, before TEXT, after TEXT, definition_commit TEXT);
CREATE INDEX IF NOT EXISTS journal_batch ON journal(batch);
CREATE VIRTUAL TABLE IF NOT EXISTS search USING fts5(ref UNINDEXED, kind UNINDEXED, collection UNINDEXED, title, text, home UNINDEXED, place UNINDEXED, crumb UNINDEXED, src UNINDEXED, tokenize = 'unicode61 remove_diacritics 2');
CREATE TABLE IF NOT EXISTS indexed (key TEXT PRIMARY KEY, stamp TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS files (id TEXT PRIMARY KEY, name TEXT NOT NULL, mime TEXT, size INTEGER, at TEXT NOT NULL, source TEXT);
CREATE TABLE IF NOT EXISTS usage (key TEXT PRIMARY KEY, count INTEGER NOT NULL DEFAULT 0, last_at TEXT);
CREATE TABLE IF NOT EXISTS growth (subject TEXT PRIMARY KEY, record TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS proposals (id TEXT PRIMARY KEY, at TEXT NOT NULL, status TEXT NOT NULL, json TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS cloud_receipts (
  helper TEXT NOT NULL, seq INTEGER NOT NULL, run TEXT, kind TEXT, outcome TEXT NOT NULL, note TEXT, pending INTEGER NOT NULL DEFAULT 1,
  PRIMARY KEY(helper, seq));
CREATE TABLE IF NOT EXISTS runs (id TEXT PRIMARY KEY, hatchling TEXT NOT NULL, request TEXT NOT NULL, status TEXT NOT NULL, started_at TEXT NOT NULL,
  ended_at TEXT, commit_id TEXT, tokens INTEGER NOT NULL DEFAULT 0, note TEXT, session TEXT);
CREATE TABLE IF NOT EXISTS events (seq INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT NOT NULL, json TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS timeline (id TEXT PRIMARY KEY, at TEXT NOT NULL, kind TEXT NOT NULL, actor TEXT NOT NULL, summary TEXT NOT NULL, reason TEXT,
  run TEXT, batch INTEGER, commit_id TEXT, undone INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS stage (id TEXT PRIMARY KEY, kind TEXT NOT NULL, at TEXT NOT NULL, json TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS threads (id TEXT PRIMARY KEY, title TEXT, created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS talks (id TEXT PRIMARY KEY, kind TEXT NOT NULL, members TEXT NOT NULL, user INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS signals (id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT NOT NULL, kind TEXT NOT NULL, subject TEXT, json TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS migrations_applied (id TEXT PRIMARY KEY, at TEXT NOT NULL, batch INTEGER);
CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS spend (id INTEGER PRIMARY KEY AUTOINCREMENT, key TEXT UNIQUE, at TEXT NOT NULL, kind TEXT NOT NULL, hatchling TEXT, module TEXT, run TEXT, model TEXT,
  billed TEXT NOT NULL, input INTEGER NOT NULL DEFAULT 0, output INTEGER NOT NULL DEFAULT 0, cache_read INTEGER NOT NULL DEFAULT 0, cache_write INTEGER NOT NULL DEFAULT 0,
  seconds REAL NOT NULL DEFAULT 0, usd REAL);
CREATE INDEX IF NOT EXISTS spend_at ON spend(at);
CREATE TABLE IF NOT EXISTS nudges (id TEXT PRIMARY KEY, at TEXT NOT NULL, status TEXT NOT NULL, json TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS polish (id TEXT PRIMARY KEY, page TEXT NOT NULL, at TEXT NOT NULL, status TEXT NOT NULL, json TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS evolution_trials (id INTEGER PRIMARY KEY, helper TEXT NOT NULL, agent TEXT NOT NULL, model TEXT NOT NULL, revision TEXT NOT NULL, at TEXT NOT NULL, status TEXT NOT NULL, detail TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS evolution_subject ON evolution_trials(helper,agent,model,revision,status);
CREATE TABLE IF NOT EXISTS evolution_lookups (run TEXT NOT NULL, helper TEXT NOT NULL, agent TEXT NOT NULL, model TEXT NOT NULL, trial INTEGER NOT NULL, full INTEGER NOT NULL, PRIMARY KEY(run,agent,model,trial));
CREATE TABLE IF NOT EXISTS evolution_actions (run TEXT NOT NULL, agent TEXT NOT NULL, model TEXT NOT NULL, trial INTEGER NOT NULL, activity TEXT NOT NULL, calls INTEGER NOT NULL, PRIMARY KEY(run,agent,model,trial,activity));
CREATE INDEX IF NOT EXISTS evolution_used ON evolution_lookups(helper,trial,full);
CREATE TABLE IF NOT EXISTS pins (page TEXT PRIMARY KEY, by TEXT NOT NULL, why TEXT, until TEXT, at TEXT NOT NULL, off INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS visits (page TEXT NOT NULL, day TEXT NOT NULL, count INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (page, day));
CREATE TABLE IF NOT EXISTS requests (id TEXT PRIMARY KEY, at TEXT NOT NULL, thread TEXT NOT NULL, hatchling TEXT NOT NULL, text TEXT NOT NULL,
  run TEXT, topic TEXT, status TEXT NOT NULL, note TEXT, updated TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS artifact_origins(file TEXT PRIMARY KEY REFERENCES files(id), run TEXT NOT NULL, request TEXT, cloud_key TEXT);
CREATE INDEX IF NOT EXISTS artifact_run ON artifact_origins(run);
CREATE TABLE IF NOT EXISTS publication_decisions(source TEXT PRIMARY KEY, until_at TEXT NOT NULL, run TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS work_steps(id TEXT PRIMARY KEY, parent TEXT, input TEXT NOT NULL, dependency TEXT, state TEXT NOT NULL, run TEXT, result TEXT);
CREATE TABLE IF NOT EXISTS phone_replies(request TEXT PRIMARY KEY, channel TEXT NOT NULL, delivery TEXT NOT NULL DEFAULT 'pending');
CREATE TABLE IF NOT EXISTS work_baselines(step TEXT PRIMARY KEY,journal_seq INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS work_run ON work_steps(run);
CREATE INDEX IF NOT EXISTS work_parent ON work_steps(parent);
CREATE INDEX IF NOT EXISTS work_state ON work_steps(state);
CREATE INDEX IF NOT EXISTS requests_run ON requests(run);
CREATE INDEX IF NOT EXISTS requests_thread ON requests(thread, status);
CREATE TABLE IF NOT EXISTS request_moves (id INTEGER PRIMARY KEY AUTOINCREMENT, request TEXT NOT NULL, at TEXT NOT NULL, by TEXT NOT NULL, status TEXT, note TEXT, action TEXT, target TEXT);
CREATE INDEX IF NOT EXISTS request_moves_request ON request_moves(request, id);
`;

export class Db {
  private db: sqlite.DatabaseSync;
  private depth = 0;
  readonly path: string;

  constructor(path: string) {
    const Ctor = (sqlite as unknown as { Database?: typeof sqlite.DatabaseSync }).Database ?? sqlite.DatabaseSync;
    this.path = path;
    this.db = new Ctor(path);
    this.db.exec("PRAGMA busy_timeout = 5000; PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL; PRAGMA foreign_keys = ON;");
    // The search index is rebuilt from what it indexes, so an older shape of it is dropped, not migrated (data/search-index.ts).
    if (this.all<{ name: string }>("PRAGMA table_info(search)").length && !this.all<{ name: string }>("PRAGMA table_info(search)").some((c) => c.name === "home")) this.db.exec("DROP TABLE search");
    this.db.exec(SCHEMA);
    openMemories(this);
    this.db.exec(PERSONAL_SCHEMA);
    if (!this.all<{name:string}>("PRAGMA table_info(personal_placements)").some(c=>c.name==="revision")) this.db.exec("ALTER TABLE personal_placements ADD COLUMN revision INTEGER NOT NULL DEFAULT 1");
    const mailColumns=new Set(this.all<{name:string}>("PRAGMA table_info(personal_messages)").map(c=>c.name));
    if (!mailColumns.has("direction")) this.db.exec("ALTER TABLE personal_messages ADD COLUMN direction TEXT NOT NULL DEFAULT 'in'");
    if (!mailColumns.has("seq")) this.db.exec("ALTER TABLE personal_messages ADD COLUMN seq INTEGER NOT NULL DEFAULT 0");
    // Added after the first eggs were made: the commit that undid a change, so the change can be redone.
    if (!this.all<{ name: string }>("PRAGMA table_info(timeline)").some((c) => c.name === "undo_commit")) this.db.exec("ALTER TABLE timeline ADD COLUMN undo_commit TEXT");
    // Added later: what started a run, so the daily run count leaves out what the owner asked for.
    if (!this.all<{ name: string }>("PRAGMA table_info(runs)").some((c) => c.name === "origin")) this.db.exec("ALTER TABLE runs ADD COLUMN origin TEXT");
    const runColumns = new Set(this.all<{ name: string }>("PRAGMA table_info(runs)").map((c) => c.name));
    if (!runColumns.has("resumed_from")) this.db.exec("ALTER TABLE runs ADD COLUMN resumed_from TEXT");
    if (!runColumns.has("restart_context")) this.db.exec("ALTER TABLE runs ADD COLUMN restart_context TEXT");
    if (!runColumns.has("source")) this.transaction(() => {
      this.db.exec("ALTER TABLE runs ADD COLUMN source TEXT");
      this.db.exec(`UPDATE runs SET source = COALESCE(origin, 'chat');
        INSERT INTO meta (key, value)
          SELECT 'mixed:' || key, value FROM meta WHERE key LIKE 'session:%'
          AND value IN (SELECT session FROM runs WHERE source != 'chat' AND session IS NOT NULL);
        UPDATE stage SET json = json_set(json, '$.source', COALESCE(
          (SELECT source FROM runs WHERE id = json_extract(stage.json, '$.run')), 'chat'))
        WHERE kind = 'bubble' AND json_extract(json, '$.source') IS NULL`);
    });
    // A request can be a goal: kept at until it is reached (plan/26-several-at-once.md).
    const asked = new Set(this.all<{ name: string }>("PRAGMA table_info(requests)").map((c) => c.name));
    if (!asked.has("expected")) this.db.exec("ALTER TABLE requests ADD COLUMN expected TEXT");
    if (!asked.has("result_id")) this.db.exec("ALTER TABLE requests ADD COLUMN result_id TEXT");
    if (!asked.has("goal")) this.db.exec("ALTER TABLE requests ADD COLUMN goal INTEGER NOT NULL DEFAULT 0");
    if (!asked.has("tries")) this.db.exec("ALTER TABLE requests ADD COLUMN tries TEXT");
    if (!asked.has("options")) this.db.exec("ALTER TABLE requests ADD COLUMN options TEXT");
    if (!asked.has("owner_words")) this.db.exec("ALTER TABLE requests ADD COLUMN owner_words TEXT");
    if (!asked.has("next_step")) this.db.exec("ALTER TABLE requests ADD COLUMN next_step TEXT");
    if (!asked.has("said")) this.db.exec("ALTER TABLE requests ADD COLUMN said TEXT");
    if (!asked.has("retry_at")) this.transaction(() => {
      this.db.exec("ALTER TABLE requests ADD COLUMN retry_at INTEGER");
      // Older versions kept the wake-up only in memory. Restore a retry only for a matching unfinished attempt.
      this.db.exec(`UPDATE requests SET retry_at=0 WHERE goal=1 AND status='open' AND json_valid(tries)
        AND json_extract(tries,'$[#-1].owner') IS NULL AND
        ((run IN (SELECT id FROM runs WHERE status='done') AND lower(note)=json_extract(tries,'$[#-1].end'))
         OR (run IN (SELECT id FROM runs WHERE status='failed' AND runs.note=requests.note) AND json_extract(tries,'$[#-1].end')='failed'))`);
    });
  }

  all<T = Row>(sql: string, ...params: Param[]): T[] { return this.db.prepare(sql).all(...params) as T[]; }
  get<T = Row>(sql: string, ...params: Param[]): T | undefined { return this.db.prepare(sql).get(...params) as T | undefined; }
  run(sql: string, ...params: Param[]): { changes: number; lastInsertRowid: number } {
    const r = this.db.prepare(sql).run(...params);
    return { changes: Number(r.changes), lastInsertRowid: Number(r.lastInsertRowid) };
  }
  exec(sql: string): void { this.db.exec(sql); }

  /** Atomic: it all applies or none of it does. Nested calls join the outer transaction. */
  transaction<T>(fn: () => T): T {
    if (this.depth > 0) return fn();
    this.db.exec("BEGIN IMMEDIATE");
    this.depth++;
    try { const out = fn(); this.db.exec("COMMIT"); return out; }
    catch (e) { this.db.exec("ROLLBACK"); throw e; }
    finally { this.depth--; }
  }

  meta(key: string): string | undefined { return this.get<{ value: string }>("SELECT value FROM meta WHERE key = ?", key)?.value; }
  setMeta(key: string, value: string): void { this.run("INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value", key, value); }

  /** A copy of the database file, taken before a migration rewrites values. */
  async snapshot(to: string): Promise<void> { await sqlite.backup(this.db, to); }
  close(): void { this.db.close(); }
}
