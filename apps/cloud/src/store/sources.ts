// What the Hub keeps about a source of app events: the owner's key and the delivery secret, sealed; which trigger
// of which hatchling each instance at the source belongs to; the deliveries already seen; and a count by month.
// The instance ids live here and nowhere else: a hatchling's file never holds one.
import type { SourceName, SourceTriggerState } from "@egg/schema";
import type { Sealed } from "../vault-crypto.ts";
import type { Sql } from "./sql.ts";

export type SourceRow = { source: SourceName; shown: string; iv: string; ct: string; at: string };
/** `settings` is JSON. `instance` is the source's own id for the trigger, null until it is made there. */
export type TriggerRow = {
  hatchling: string; trigger: string; source: SourceName; app: string; event: string; name: string; settings: string;
  instance: string | null; state: SourceTriggerState; note: string | null; at: string;
};

export function migrateSources(sql: Sql): void {
  sql.exec(`CREATE TABLE IF NOT EXISTS sources (source TEXT PRIMARY KEY, shown TEXT NOT NULL, iv TEXT NOT NULL, ct TEXT NOT NULL, at TEXT NOT NULL)`);
  sql.exec(`CREATE TABLE IF NOT EXISTS source_triggers (
    hatchling TEXT NOT NULL, trigger TEXT NOT NULL, source TEXT NOT NULL, app TEXT NOT NULL, event TEXT NOT NULL, name TEXT NOT NULL,
    settings TEXT NOT NULL, instance TEXT, state TEXT NOT NULL, note TEXT, at TEXT NOT NULL, PRIMARY KEY (hatchling, trigger))`);
  sql.exec(`CREATE TABLE IF NOT EXISTS source_seen (source TEXT NOT NULL, id TEXT NOT NULL, at TEXT NOT NULL, PRIMARY KEY (source, id))`);
  sql.exec(`CREATE TABLE IF NOT EXISTS source_count (source TEXT NOT NULL, month TEXT NOT NULL, n INTEGER NOT NULL, PRIMARY KEY (source, month))`);
}

export const getSource = (sql: Sql, source: SourceName): SourceRow | null => sql.exec<SourceRow>(`SELECT * FROM sources WHERE source = ?`, source)[0] ?? null;

export function putSource(sql: Sql, source: SourceName, shown: string, sealed: Sealed, now: Date): void {
  sql.exec(`INSERT INTO sources (source, shown, iv, ct, at) VALUES (?, ?, ?, ?, ?) ON CONFLICT(source) DO UPDATE SET shown = excluded.shown, iv = excluded.iv, ct = excluded.ct, at = excluded.at`,
    source, shown, sealed.iv, sealed.ct, now.toISOString());
}

export function dropSource(sql: Sql, source: SourceName): boolean {
  sql.exec(`DELETE FROM source_seen WHERE source = ?`, source);
  return sql.exec(`DELETE FROM sources WHERE source = ? RETURNING source`, source).length > 0;
}

export const triggersOf = (sql: Sql, hatchling: string): TriggerRow[] => sql.exec<TriggerRow>(`SELECT * FROM source_triggers WHERE hatchling = ? ORDER BY trigger`, hatchling);
export const triggersFrom = (sql: Sql, source: SourceName): TriggerRow[] => sql.exec<TriggerRow>(`SELECT * FROM source_triggers WHERE source = ? ORDER BY hatchling, trigger`, source);
export const byInstance = (sql: Sql, source: SourceName, instance: string): TriggerRow | null =>
  sql.exec<TriggerRow>(`SELECT * FROM source_triggers WHERE source = ? AND instance = ?`, source, instance)[0] ?? null;

export function putTrigger(sql: Sql, row: Omit<TriggerRow, "at">, now: Date): void {
  sql.exec(`INSERT INTO source_triggers (hatchling, trigger, source, app, event, name, settings, instance, state, note, at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(hatchling, trigger) DO UPDATE SET source = excluded.source, app = excluded.app, event = excluded.event, name = excluded.name,
      settings = excluded.settings, instance = excluded.instance, state = excluded.state, note = excluded.note, at = excluded.at`,
    row.hatchling, row.trigger, row.source, row.app, row.event, row.name, row.settings, row.instance, row.state, row.note, now.toISOString());
}

export function setTrigger(sql: Sql, row: Pick<TriggerRow, "hatchling" | "trigger">, instance: string | null, state: SourceTriggerState, note: string | null = null): void {
  sql.exec(`UPDATE source_triggers SET instance = ?, state = ?, note = ? WHERE hatchling = ? AND trigger = ?`, instance, state, note?.slice(0, 200) ?? null, row.hatchling, row.trigger);
}

export function dropTrigger(sql: Sql, row: Pick<TriggerRow, "hatchling" | "trigger">): void {
  sql.exec(`DELETE FROM source_triggers WHERE hatchling = ? AND trigger = ?`, row.hatchling, row.trigger);
}

/** False for a delivery already seen. A source sends one again when the answer to it was slow or lost. */
export function firstDelivery(sql: Sql, source: SourceName, id: string, now: Date): boolean {
  sql.exec(`DELETE FROM source_seen WHERE at < ?`, new Date(now.getTime() - 24 * 3600_000).toISOString());
  return sql.exec(`INSERT INTO source_seen (source, id, at) VALUES (?, ?, ?) ON CONFLICT DO NOTHING RETURNING id`, source, id.slice(0, 200), now.toISOString()).length > 0;
}

const monthOf = (now: Date): string => now.toISOString().slice(0, 7);

export function countDelivery(sql: Sql, source: SourceName, now: Date): void {
  sql.exec(`INSERT INTO source_count (source, month, n) VALUES (?, ?, 1) ON CONFLICT(source, month) DO UPDATE SET n = n + 1`, source, monthOf(now));
}

/** Deliveries this calendar month, in UTC, as the source counts its own month. */
export const deliveriesThisMonth = (sql: Sql, source: SourceName, now: Date): number =>
  sql.exec<{ n: number }>(`SELECT n FROM source_count WHERE source = ? AND month = ?`, source, monthOf(now))[0]?.n ?? 0;
