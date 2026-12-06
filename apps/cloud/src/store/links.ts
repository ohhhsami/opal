// The private link that is live now, if one is. Its address and its browser's key are kept as hashes only.
// Design: plan/52-private-links.md.
import type { ChannelName, LinkKind } from "@egg/schema";
import type { Ref } from "../channels/adapter.ts";
import type { Sql } from "./sql.ts";

/** The card a link was asked from: a screen taken over through the link answers it when the owner is done. */
export type LinkCard = { channel: ChannelName; hatchling: string; approval: string; press: Ref | null };

export type LinkRow = {
  id: string;
  /** SHA-256 of what the address ends in. */
  token: string;
  /** SHA-256 of what the one browser holds. null until the link is opened. */
  session: string | null;
  kind: LinkKind;
  /** Whose screen. null for Opal itself. */
  hatchling: string | null;
  /** Where in Opal it opens. */
  deep: string;
  card: string | null;
  name: string;
  expires: number;
};

export function migrateLinks(sql: Sql): void {
  sql.exec(`CREATE TABLE IF NOT EXISTS links (
    id TEXT PRIMARY KEY, token TEXT NOT NULL UNIQUE, session TEXT, kind TEXT NOT NULL, hatchling TEXT,
    deep TEXT NOT NULL, card TEXT, name TEXT NOT NULL, expires INTEGER NOT NULL)`);
}

export function addLink(sql: Sql, row: LinkRow): void {
  sql.exec(`INSERT INTO links (id, token, session, kind, hatchling, deep, card, name, expires) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    row.id, row.token, row.session, row.kind, row.hatchling, row.deep, row.card, row.name, row.expires);
}

export const linkById = (sql: Sql, id: string, now: number): LinkRow | null =>
  sql.exec<LinkRow>(`SELECT * FROM links WHERE id = ? AND expires > ?`, id, now)[0] ?? null;
export const linkByToken = (sql: Sql, token: string, now: number): LinkRow | null =>
  sql.exec<LinkRow>(`SELECT * FROM links WHERE token = ? AND expires > ?`, token, now)[0] ?? null;
export const linkBySession = (sql: Sql, session: string, now: number): LinkRow | null =>
  sql.exec<LinkRow>(`SELECT * FROM links WHERE session = ? AND expires > ?`, session, now)[0] ?? null;

/** The first browser to open a link is the only one that ever does. */
export const claimLink = (sql: Sql, token: string, session: string, now: number): LinkRow | null =>
  sql.exec<LinkRow>(`UPDATE links SET session = ? WHERE token = ? AND session IS NULL AND expires > ? RETURNING *`, session, token, now)[0] ?? null;

export const allLinks = (sql: Sql): LinkRow[] => sql.exec<LinkRow>(`SELECT * FROM links`);
export const dropLink = (sql: Sql, id: string): boolean => sql.exec(`DELETE FROM links WHERE id = ? RETURNING id`, id).length > 0;
