// Accounts, their passkeys, the codes that link a copy of Egg, and what each account has published.
import type { Account } from "@egg/schema";
import type { Sql } from "../store/sql.ts";

export const CHALLENGE_MS = 5 * 60 * 1000;
export const LINK_MS = 10 * 60 * 1000;

export function migrateAccounts(sql: Sql): void {
  sql.exec("CREATE TABLE IF NOT EXISTS accounts (id TEXT PRIMARY KEY, name TEXT NOT NULL UNIQUE, created TEXT NOT NULL)");
  sql.exec("CREATE TABLE IF NOT EXISTS passkeys (id TEXT PRIMARY KEY, account TEXT NOT NULL, public_key TEXT NOT NULL, counter INTEGER NOT NULL, transports TEXT NOT NULL, created TEXT NOT NULL)");
  sql.exec("CREATE TABLE IF NOT EXISTS challenges (challenge TEXT PRIMARY KEY, name TEXT, account TEXT, expires INTEGER NOT NULL)");
  sql.exec("CREATE TABLE IF NOT EXISTS links (code TEXT PRIMARY KEY, secret TEXT NOT NULL, account TEXT, expires INTEGER NOT NULL)");
  sql.exec("CREATE TABLE IF NOT EXISTS owned (account TEXT NOT NULL, site TEXT NOT NULL, source TEXT NOT NULL, created TEXT NOT NULL, PRIMARY KEY (account, site))");
  sql.exec("CREATE INDEX IF NOT EXISTS owned_source ON owned (account, source)");
  sql.exec("CREATE INDEX IF NOT EXISTS accounts_bare ON accounts (replace(name, '-', ''))");
  sql.exec("CREATE TABLE IF NOT EXISTS attempts (who TEXT NOT NULL, slot INTEGER NOT NULL, n INTEGER NOT NULL, PRIMARY KEY (who, slot))");
  sql.exec("CREATE TABLE IF NOT EXISTS worlds (account TEXT NOT NULL, world TEXT NOT NULL, created TEXT NOT NULL, PRIMARY KEY (account, world))");
  for (const add of ["ALTER TABLE accounts ADD COLUMN valid_after INTEGER NOT NULL DEFAULT 0", "ALTER TABLE links ADD COLUMN grant TEXT", "ALTER TABLE links ADD COLUMN port INTEGER NOT NULL DEFAULT 0"]) {
    try { sql.exec(add); } catch { /* already there */ }
  }
}

export type Passkey = { id: string; account: string; publicKey: string; counter: number; transports: string[] };
type PasskeyRow = { id: string; account: string; public_key: string; counter: number; transports: string };

export const accountByName = (sql: Sql, name: string): Account | null => sql.exec<Account>("SELECT id, name FROM accounts WHERE name = ?", name)[0] ?? null;
/** Whether a name, written as an account name is with no dashes, is an account's: a guest may not take it. */
export const nameTaken = (sql: Sql, bare: string): boolean => !!bare && sql.exec("SELECT 1 FROM accounts WHERE replace(name, '-', '') = ? LIMIT 1", bare).length > 0;
export const accountById = (sql: Sql, id: string): Account | null => sql.exec<Account>("SELECT id, name FROM accounts WHERE id = ?", id)[0] ?? null;

export function addAccount(sql: Sql, account: Account, key: Omit<Passkey, "account">, now: Date): void {
  sql.exec("INSERT INTO accounts (id, name, created) VALUES (?, ?, ?)", account.id, account.name, now.toISOString());
  sql.exec("INSERT INTO passkeys (id, account, public_key, counter, transports, created) VALUES (?, ?, ?, ?, ?, ?)",
    key.id, account.id, key.publicKey, key.counter, JSON.stringify(key.transports), now.toISOString());
}

export function passkey(sql: Sql, id: string): Passkey | null {
  const row = sql.exec<PasskeyRow>("SELECT * FROM passkeys WHERE id = ?", id)[0];
  return row ? { id: row.id, account: row.account, publicKey: row.public_key, counter: row.counter, transports: JSON.parse(row.transports) as string[] } : null;
}
export const bumpCounter = (sql: Sql, id: string, counter: number): void => void sql.exec("UPDATE passkeys SET counter = ? WHERE id = ?", counter, id);

/** A challenge is used once. */
export function keepChallenge(sql: Sql, challenge: string, who: { name?: string; account?: string }, now: Date): void {
  sql.exec("DELETE FROM challenges WHERE expires < ?", now.getTime());
  sql.exec("INSERT OR REPLACE INTO challenges (challenge, name, account, expires) VALUES (?, ?, ?, ?)", challenge, who.name ?? null, who.account ?? null, now.getTime() + CHALLENGE_MS);
}
export function takeChallenge(sql: Sql, challenge: string, now: Date): { name: string | null; account: string | null } | null {
  const row = sql.exec<{ name: string | null; account: string | null }>("DELETE FROM challenges WHERE challenge = ? AND expires >= ? RETURNING name, account", challenge, now.getTime())[0];
  return row ?? null;
}

/**
 * Linking a copy of Egg, the way a native app signs in: Egg keeps a secret and listens on this computer; the code
 * goes in the address the owner opens. Saying yes makes a grant that the browser carries back to Egg on 127.0.0.1,
 * and only the secret and the grant together are worth a session. A link sent by someone else gets them nothing:
 * the grant never leaves the computer of whoever said yes.
 */
export function startLink(sql: Sql, code: string, secretHash: string, port: number, now: Date): void {
  sql.exec("DELETE FROM links WHERE expires < ?", now.getTime());
  sql.exec("INSERT INTO links (code, secret, account, expires, port) VALUES (?, ?, NULL, ?, ?)", code, secretHash, now.getTime() + LINK_MS, port);
}
/** The port Egg listens on, once: saying yes twice gives nothing. */
export function approveLink(sql: Sql, code: string, account: string, grantHash: string, now: Date): number | null {
  return sql.exec<{ port: number }>("UPDATE links SET account = ?, grant = ? WHERE code = ? AND account IS NULL AND expires >= ? RETURNING port", account, grantHash, code, now.getTime())[0]?.port ?? null;
}
/** The account, once, for the right secret and grant. Anything else ends the link. */
export function takeLink(sql: Sql, code: string, secretHash: string, grantHash: string, now: Date): Account | null {
  const row = sql.exec<{ account: string | null; secret: string; grant: string | null }>("DELETE FROM links WHERE code = ? AND expires >= ? RETURNING account, secret, grant", code, now.getTime())[0];
  if (!row?.account || !row.grant || row.secret !== secretHash || row.grant !== grantHash) return null;
  return accountById(sql, row.account);
}

/** Every session made before now stops counting: signing out everywhere. */
export const endSessions = (sql: Sql, account: string, now: Date): void => void sql.exec("UPDATE accounts SET valid_after = ? WHERE id = ?", now.getTime(), account);
export const sessionLive = (sql: Sql, account: string, issued: number): boolean =>
  (sql.exec<{ valid_after: number }>("SELECT valid_after FROM accounts WHERE id = ?", account)[0]?.valid_after ?? Infinity) <= issued;

export const ATTEMPT_SLOT_MS = 10 * 60 * 1000;
/** False once one address has asked too often in ten minutes. */
export function mayTry(sql: Sql, who: string, limit: number, now: Date): boolean {
  const slot = Math.floor(now.getTime() / ATTEMPT_SLOT_MS);
  sql.exec("DELETE FROM attempts WHERE slot < ?", slot);
  const n = sql.exec<{ n: number }>("INSERT INTO attempts (who, slot, n) VALUES (?, ?, 1) ON CONFLICT (who, slot) DO UPDATE SET n = n + 1 RETURNING n", who, slot)[0]?.n ?? 1;
  return n <= limit;
}

export type Owned = { site: string; source: string };
export const ownedBy = (sql: Sql, account: string): Owned[] => sql.exec<Owned>("SELECT site, source FROM owned WHERE account = ? ORDER BY created DESC", account);
export const ownedSource = (sql: Sql, account: string, source: string): string | null =>
  sql.exec<{ site: string }>("SELECT site FROM owned WHERE account = ? AND source = ?", account, source)[0]?.site ?? null;
export const own = (sql: Sql, account: string, site: string, source: string, now: Date): void =>
  void sql.exec("INSERT INTO owned (account, site, source, created) VALUES (?, ?, ?, ?) ON CONFLICT (account, site) DO UPDATE SET source = excluded.source", account, site, source, now.toISOString());
export const disown = (sql: Sql, account: string, site: string): void => void sql.exec("DELETE FROM owned WHERE account = ? AND site = ?", account, site);

/** A world of the account's own (plan/36-own-worlds.md). False when it already has as many as it may. */
export function ownWorld(sql: Sql, account: string, world: string, most: number, now: Date): boolean {
  const others = sql.exec<{ n: number }>("SELECT COUNT(*) AS n FROM worlds WHERE account = ? AND world != ?", account, world)[0]?.n ?? 0;
  if (others >= most) return false;
  sql.exec("INSERT OR IGNORE INTO worlds (account, world, created) VALUES (?, ?, ?)", account, world, now.toISOString());
  return true;
}
export const disownWorld = (sql: Sql, account: string, world: string): void => void sql.exec("DELETE FROM worlds WHERE account = ? AND world = ?", account, world);
export const ownedWorlds = (sql: Sql, account: string): string[] =>
  sql.exec<{ world: string }>("SELECT world FROM worlds WHERE account = ? ORDER BY created DESC, world", account).map((r) => r.world);
