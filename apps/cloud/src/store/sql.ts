// The storage seam. The object passes its SQLite; tests pass node:sqlite. Stores never see anything else.
export type Row = Record<string, unknown>;

export interface Sql {
  exec<T = Row>(query: string, ...params: unknown[]): T[];
}

const TABLES = [
  `CREATE TABLE IF NOT EXISTS work_queue (
     id TEXT PRIMARY KEY, trigger TEXT NOT NULL, payload TEXT NOT NULL, state TEXT NOT NULL DEFAULT 'queued',
     run TEXT UNIQUE, note TEXT, delivery TEXT)`,
  `CREATE TABLE IF NOT EXISTS reply_outbox(operation TEXT PRIMARY KEY, channel TEXT, request TEXT, text TEXT, state TEXT)`,
  `CREATE INDEX IF NOT EXISTS queued_work ON work_queue(state)`,
  `CREATE TABLE IF NOT EXISTS meta (k TEXT PRIMARY KEY, v TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS blobs (name TEXT NOT NULL, i INTEGER NOT NULL, chunk TEXT NOT NULL, PRIMARY KEY (name, i))`,
  `CREATE TABLE IF NOT EXISTS inbox (
     seq INTEGER PRIMARY KEY, key TEXT NOT NULL UNIQUE, run TEXT NOT NULL, at TEXT NOT NULL, base_commit TEXT,
     kind TEXT NOT NULL, risk TEXT NOT NULL, payload TEXT NOT NULL, why TEXT NOT NULL, sources TEXT NOT NULL,
     outcome TEXT, note TEXT, acked_at TEXT)`,
  `CREATE INDEX IF NOT EXISTS inbox_run ON inbox(run)`,
  `CREATE TABLE IF NOT EXISTS activity (seq INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT NOT NULL, run TEXT, kind TEXT NOT NULL, text TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS approvals (
     id TEXT PRIMARY KEY, at TEXT NOT NULL, run TEXT NOT NULL, action TEXT NOT NULL, detail TEXT NOT NULL,
     expires_at TEXT NOT NULL, status TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS rules (action TEXT PRIMARY KEY, at TEXT NOT NULL)`,
  // A yes that was used by the call it was raised for: plan/43-app-actions.md, plan/44-wallet.md.
  `CREATE TABLE IF NOT EXISTS spent (approval TEXT PRIMARY KEY, at TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS runs (
     id TEXT PRIMARY KEY, at TEXT NOT NULL, day TEXT NOT NULL, trigger TEXT NOT NULL, task TEXT, base_commit TEXT,
     status TEXT NOT NULL, outcome TEXT, tokens INTEGER NOT NULL DEFAULT 0, log_offset INTEGER NOT NULL DEFAULT 0,
     attempts INTEGER NOT NULL DEFAULT 0, ended_at TEXT)`,
  `CREATE TABLE IF NOT EXISTS processes (name TEXT PRIMARY KEY, command TEXT NOT NULL, at TEXT NOT NULL)`,
];

/** Columns added after a table was first made. Adding one that is there already fails, which is fine. */
const COLUMNS = [`ALTER TABLE work_queue ADD COLUMN expected TEXT`, `ALTER TABLE work_queue ADD COLUMN verification TEXT`, `ALTER TABLE runs ADD COLUMN answer TEXT`, `ALTER TABLE approvals ADD COLUMN remark TEXT`, `ALTER TABLE runs ADD COLUMN scope TEXT`, `ALTER TABLE inbox ADD COLUMN mac TEXT`];

export function migrate(sql: Sql): void {
  for (const ddl of TABLES) sql.exec(ddl);
  for (const ddl of COLUMNS) { try { sql.exec(ddl); } catch { /* already there */ } }
}

export function getMeta<T>(sql: Sql, key: string): T | null {
  const row = sql.exec<{ v: string }>(`SELECT v FROM meta WHERE k = ?`, key)[0];
  return row ? (JSON.parse(row.v) as T) : null;
}

export function setMeta(sql: Sql, key: string, value: unknown): void {
  sql.exec(`INSERT INTO meta (k, v) VALUES (?, ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v`, key, JSON.stringify(value));
}

export function bumpMeta(sql: Sql, key: string): number {
  const next = (getMeta<number>(sql, key) ?? 0) + 1;
  setMeta(sql, key, next);
  return next;
}

// A SQLite value in a Durable Object tops out at 2 MB, so large text is stored in pieces.
const CHUNK = 400_000;

export function putBlob(sql: Sql, name: string, text: string): void {
  sql.exec(`DELETE FROM blobs WHERE name = ?`, name);
  for (let i = 0; i * CHUNK < text.length || i === 0; i++) {
    sql.exec(`INSERT INTO blobs (name, i, chunk) VALUES (?, ?, ?)`, name, i, text.slice(i * CHUNK, (i + 1) * CHUNK));
  }
}

export function getBlob(sql: Sql, name: string): string | null {
  const rows = sql.exec<{ chunk: string }>(`SELECT chunk FROM blobs WHERE name = ? ORDER BY i`, name);
  return rows.length ? rows.map((r) => r.chunk).join("") : null;
}
