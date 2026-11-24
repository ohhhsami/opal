// The vault's rows. Values are sealed before they get here; only names and hosts are ever listed.
import { z } from "zod";
import { hostMatches } from "../net/policy.ts";
import type { Sealed } from "../vault-crypto.ts";
import type { Sql } from "./sql.ts";

export const VaultName = z.string().regex(/^[A-Za-z0-9_]{1,64}$/);
/** A host or "*.host". A bare "*" is refused: a secret must be bound to somewhere. */
const VaultHost = z.string().regex(/^(\*\.)?([a-z0-9-]+\.)+[a-z0-9-]+$/i);
export const VaultPut = z.strictObject({ value: z.string().min(1).max(8192), hosts: z.array(VaultHost).min(1).max(20) });

export type VaultEntry = { name: string; hosts: string[] };
type VaultRow = { name: string; hosts: string; iv: string; ct: string };

export function migrateVault(sql: Sql): void {
  sql.exec(`CREATE TABLE IF NOT EXISTS vault (name TEXT PRIMARY KEY, hosts TEXT NOT NULL, iv TEXT NOT NULL, ct TEXT NOT NULL, at TEXT NOT NULL)`);
}

export function putEntry(sql: Sql, name: string, hosts: string[], sealed: Sealed, now: Date): void {
  sql.exec(
    `INSERT INTO vault (name, hosts, iv, ct, at) VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(name) DO UPDATE SET hosts = excluded.hosts, iv = excluded.iv, ct = excluded.ct, at = excluded.at`,
    name, JSON.stringify(hosts.map((h) => h.toLowerCase())), sealed.iv, sealed.ct, now.toISOString(),
  );
}

export function listEntries(sql: Sql): VaultEntry[] {
  return sql.exec<VaultRow>(`SELECT name, hosts FROM vault ORDER BY name`).map((r) => ({ name: r.name, hosts: JSON.parse(r.hosts) as string[] }));
}

export function deleteEntry(sql: Sql, name: string): boolean {
  return sql.exec(`DELETE FROM vault WHERE name = ? RETURNING name`, name).length > 0;
}

/** The sealed rows a request to `host` may use, out of the names it asked for. */
export function sealedFor(sql: Sql, host: string, names: string[]): (VaultEntry & { sealed: Sealed })[] {
  return sql.exec<VaultRow>(`SELECT * FROM vault`)
    .map((r) => ({ name: r.name, hosts: JSON.parse(r.hosts) as string[], sealed: { iv: r.iv, ct: r.ct } }))
    .filter((e) => names.includes(e.name) && e.hosts.some((p) => hostMatches(p, host)));
}
