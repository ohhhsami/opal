// A person's own figures (plan/37-creatures.md): each a creature document kept with the account, by an id unique on
// the whole network, and the reference the account wears. Plain SQL, so the Accounts object and the tests share it.
import { clampCreature, CREATURE_LIMITS, type CreatureDoc } from "@egg/schema/creature";
import { creatureOf } from "@egg/schema/world";
import type { Sql } from "../store/sql.ts";

export function migrateFigures(sql: Sql): void {
  sql.exec("CREATE TABLE IF NOT EXISTS figures (id TEXT PRIMARY KEY, account TEXT NOT NULL, doc TEXT NOT NULL, updated TEXT NOT NULL)");
  sql.exec("CREATE INDEX IF NOT EXISTS figures_account ON figures (account, updated)");
  sql.exec("CREATE TABLE IF NOT EXISTS looks (account TEXT PRIMARY KEY, look TEXT NOT NULL)");
}

export type Kept = { ok: true; doc: CreatureDoc; fixed: string[] } | { ok: false; status: number; error: string };

const parse = (text: string): CreatureDoc => JSON.parse(text) as CreatureDoc;

export const figuresOf = (sql: Sql, account: string): CreatureDoc[] =>
  sql.exec<{ doc: string }>("SELECT doc FROM figures WHERE account = ? ORDER BY updated, id", account).map((r) => parse(r.doc));

export function figure(sql: Sql, id: string): CreatureDoc | null {
  const row = sql.exec<{ doc: string }>("SELECT doc FROM figures WHERE id = ?", id)[0];
  return row ? parse(row.doc) : null;
}

export const ownerOf = (sql: Sql, id: string): string | null => sql.exec<{ account: string }>("SELECT account FROM figures WHERE id = ?", id)[0]?.account ?? null;

/**
 * Keeps a figure for an account. `id` is the one it is kept under: a figure of theirs is written again, a new one
 * is added while they have fewer than fifty. The document is clamped first and refused only when it is too large.
 */
export function keepFigure(sql: Sql, account: string, id: string, raw: unknown, now: Date): Kept {
  const owner = ownerOf(sql, id);
  if (owner !== null && owner !== account) return { ok: false, status: 403, error: "Not yours" };
  if (owner === null) {
    const count = sql.exec<{ n: number }>("SELECT COUNT(*) AS n FROM figures WHERE account = ?", account)[0]?.n ?? 0;
    if (count >= CREATURE_LIMITS.owned) return { ok: false, status: 409, error: `${CREATURE_LIMITS.owned} at most. Remove one first` };
  }
  const { doc, fixed } = clampCreature(raw);
  doc.id = id;
  const { thumbnail: _thumbnail, ...body } = doc;
  if (new TextEncoder().encode(JSON.stringify(body)).length > CREATURE_LIMITS.bytes) return { ok: false, status: 413, error: "That figure is too large" };
  const text = JSON.stringify(doc);
  sql.exec("INSERT INTO figures (id, account, doc, updated) VALUES (?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET doc = excluded.doc, updated = excluded.updated", id, account, text, now.toISOString());
  return { ok: true, doc, fixed };
}

/** Removes a figure of the account's. False when it was not theirs. The look stays: a reference to nothing falls back. */
export function dropFigure(sql: Sql, account: string, id: string): boolean {
  return sql.exec<{ id: string }>("DELETE FROM figures WHERE id = ? AND account = ? RETURNING id", id, account).length > 0;
}

export const lookOf = (sql: Sql, account: string): string => sql.exec<{ look: string }>("SELECT look FROM looks WHERE account = ?", account)[0]?.look ?? "";

/** Keeps the reference the account wears. An empty or unknown one clears it. */
export function setLook(sql: Sql, account: string, look: unknown): string {
  const ref = creatureOf(look);
  if (ref) sql.exec("INSERT INTO looks (account, look) VALUES (?, ?) ON CONFLICT(account) DO UPDATE SET look = excluded.look", account, ref);
  else sql.exec("DELETE FROM looks WHERE account = ?", account);
  return ref;
}
