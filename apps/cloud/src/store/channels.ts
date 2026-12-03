// What the Hub keeps about a chat channel: what the owner typed, sealed, the one paired chat and how to reach it,
// the calls already seen, and the messages still waiting to see who answers them.
import type { ChannelName, ChannelState } from "@egg/schema";
import type { Sealed } from "../vault-crypto.ts";
import { migrateCalls } from "./calls.ts";
import { migrateContacts } from "./contacts.ts";
import type { Sql } from "./sql.ts";

export const CODE_MS = 10 * 60_000;
/** No 0, O, 1, I or L, so a code read off a screen is typed right. */
const ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";

export type ChannelRow = {
  channel: ChannelName; bot: string; secret: string; iv: string; ct: string;
  chat: string | null; code: string | null; code_expires: string | null;
  /** JSON. `shown` is what a link to the bot needs. `chat_ref` is how to reach the paired chat. `asked` is the approval waiting for 1, 2 or 3. */
  shown: string | null; chat_ref: string | null; asked: string | null;
};
/** An approval card, or a message to someone, waiting for 1, 2 or 3 on a channel with no buttons. */
export type Asked = { hatchling: string; approval: string } | { message: string };
export type Pending = { id: string; channel: ChannelName; text: string; at: string; due: number; state: "waiting" | "local" | "cloud" };

export function migrateChannels(sql: Sql): void {
  sql.exec(`CREATE TABLE IF NOT EXISTS channels (
    channel TEXT PRIMARY KEY, bot TEXT NOT NULL, secret TEXT NOT NULL, iv TEXT NOT NULL, ct TEXT NOT NULL,
    chat TEXT, code TEXT, code_expires TEXT, last_update INTEGER NOT NULL DEFAULT 0, at TEXT NOT NULL,
    shown TEXT, chat_ref TEXT, asked TEXT)`);
  // A table made before there were several channels lacks these.
  for (const column of ["shown", "chat_ref", "asked"]) {
    try { sql.exec(`ALTER TABLE channels ADD COLUMN ${column} TEXT`); } catch { /* It is there. */ }
  }
  sql.exec(`CREATE TABLE IF NOT EXISTS chat_seen (channel TEXT NOT NULL, id TEXT NOT NULL, at TEXT NOT NULL, PRIMARY KEY (channel, id))`);
  sql.exec(`CREATE TABLE IF NOT EXISTS chat_pending (id TEXT PRIMARY KEY, channel TEXT NOT NULL, text TEXT NOT NULL, at TEXT NOT NULL, due INTEGER NOT NULL, state TEXT NOT NULL)`);
  migrateContacts(sql);
  migrateCalls(sql);
}

export function getChannel(sql: Sql, channel: ChannelName): ChannelRow | null {
  return sql.exec<ChannelRow>(`SELECT * FROM channels WHERE channel = ?`, channel)[0] ?? null;
}

/** A new token is a new bot: the paired chat and any code are dropped. */
export function putChannel(sql: Sql, channel: ChannelName, bot: string, shown: Record<string, string>, sealed: Sealed, now: Date): void {
  sql.exec(`DELETE FROM channels WHERE channel = ?`, channel);
  sql.exec(`INSERT INTO channels (channel, bot, secret, iv, ct, shown, at) VALUES (?, ?, '', ?, ?, ?, ?)`, channel, bot, sealed.iv, sealed.ct, JSON.stringify(shown), now.toISOString());
}

export function dropChannel(sql: Sql, channel: ChannelName): boolean {
  sql.exec(`DELETE FROM chat_pending WHERE channel = ?`, channel);
  sql.exec(`DELETE FROM chat_seen WHERE channel = ?`, channel);
  return sql.exec(`DELETE FROM channels WHERE channel = ? RETURNING channel`, channel).length > 0;
}

export function newCode(sql: Sql, channel: ChannelName, now: Date, random: (n: number) => Uint8Array = (n) => crypto.getRandomValues(new Uint8Array(n)), alphabet = ALPHABET): string {
  const code = Array.from(random(6), (b) => alphabet[b % alphabet.length]).join("");
  sql.exec(`UPDATE channels SET code = ?, code_expires = ? WHERE channel = ?`, code, new Date(now.getTime() + CODE_MS).toISOString(), channel);
  return code;
}

/** The code is used once. Pairing replaces any chat paired before. */
export function pairChat(sql: Sql, channel: ChannelName, chat: string, ref: Record<string, string>): void {
  sql.exec(`UPDATE channels SET chat = ?, chat_ref = ?, asked = NULL, code = NULL, code_expires = NULL WHERE channel = ?`, chat, JSON.stringify(ref), channel);
}

export function setRef(sql: Sql, channel: ChannelName, ref: Record<string, string>): void {
  sql.exec(`UPDATE channels SET chat_ref = ? WHERE channel = ?`, JSON.stringify(ref), channel);
}

export function setAsked(sql: Sql, channel: ChannelName, asked: Asked | null): void {
  sql.exec(`UPDATE channels SET asked = ? WHERE channel = ?`, asked ? JSON.stringify(asked) : null, channel);
}

export function jsonOf<T>(text: string | null): T | null {
  try { return text ? (JSON.parse(text) as T) : null; } catch { return null; }
}

/** False for a call already seen. Platforms send one again when the answer to it was slow. */
export function firstSight(sql: Sql, channel: ChannelName, id: string, now: Date): boolean {
  sql.exec(`DELETE FROM chat_seen WHERE at < ?`, new Date(now.getTime() - 24 * 3600_000).toISOString());
  return sql.exec(`INSERT INTO chat_seen (channel, id, at) VALUES (?, ?, ?) ON CONFLICT DO NOTHING RETURNING id`, channel, id.slice(0, 200), now.toISOString()).length > 0;
}

export function stateOf(row: ChannelRow | null, channel: ChannelName, now: Date, link: string | null = null): ChannelState {
  const live = !!row?.code && !!row.code_expires && Date.parse(row.code_expires) > now.getTime();
  return { channel, bot: row?.bot ?? null, paired: !!row?.chat, code: live ? row!.code : null, codeExpiresAt: live ? row!.code_expires : null, link: live ? link : null };
}

export function addPending(sql: Sql, p: Pending): void {
  // A day is long past any use for these.
  sql.exec(`DELETE FROM chat_pending WHERE at < ?`, new Date(Date.parse(p.at) - 24 * 3600_000).toISOString());
  sql.exec(`INSERT INTO chat_pending (id, channel, text, at, due, state) VALUES (?, ?, ?, ?, ?, ?)`, p.id, p.channel, p.text, p.at, p.due, p.state);
}

/** Moves a waiting message to whoever asked first. null when the other side already has it. */
export function claim(sql: Sql, id: string, by: "local" | "cloud"): Pending | null {
  return sql.exec<Pending>(`UPDATE chat_pending SET state = ? WHERE id = ? AND state = 'waiting' RETURNING *`, by, id)[0] ?? null;
}

export const overdue = (sql: Sql, now: number): Pending[] => sql.exec<Pending>(`SELECT * FROM chat_pending WHERE state = 'waiting' AND due <= ? ORDER BY at`, now);
export const nextDue = (sql: Sql): number | null => sql.exec<{ due: number | null }>(`SELECT MIN(due) AS due FROM chat_pending WHERE state = 'waiting'`)[0]?.due ?? null;
