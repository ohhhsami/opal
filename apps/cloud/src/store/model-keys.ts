// The model keys the app sent: one per provider, sealed with the vault key. Kept apart from the vault, which a
// hatchling can see the names of. These are for the worker alone.
import type { ModelProvider } from "@egg/schema";
import type { Sealed } from "../vault-crypto.ts";
import type { Sql } from "./sql.ts";

export function migrateModelKeys(sql: Sql): void {
  sql.exec(`CREATE TABLE IF NOT EXISTS model_keys (provider TEXT PRIMARY KEY, iv TEXT NOT NULL, ct TEXT NOT NULL, at TEXT NOT NULL)`);
}

export function putModelKey(sql: Sql, provider: ModelProvider, sealed: Sealed, now: Date): void {
  sql.exec(`INSERT INTO model_keys (provider, iv, ct, at) VALUES (?, ?, ?, ?) ON CONFLICT(provider) DO UPDATE SET iv = excluded.iv, ct = excluded.ct, at = excluded.at`, provider, sealed.iv, sealed.ct, now.toISOString());
}

export const dropModelKey = (sql: Sql, provider: ModelProvider): void => void sql.exec(`DELETE FROM model_keys WHERE provider = ?`, provider);

export function sealedModelKey(sql: Sql, provider: string): Sealed | null {
  const row = sql.exec<{ iv: string; ct: string }>(`SELECT iv, ct FROM model_keys WHERE provider = ?`, provider)[0];
  return row ? { iv: row.iv, ct: row.ct } : null;
}

export const modelProviders = (sql: Sql): string[] => sql.exec<{ provider: string }>(`SELECT provider FROM model_keys ORDER BY provider`).map((r) => r.provider);
