// What the Hub keeps about a chat channel: the bot's sealed token, the webhook secret, the one paired chat, and
// the messages still waiting to see who answers them.
import type { ChannelName, ChannelState } from "@egg/schema";
import type { Sealed } from "../vault-crypto.ts";
import type { Sql } from "./sql.ts";

export const CODE_MS = 10 * 60_000;
/** No 0, O, 1, I or L, so a code read off a screen is typed right. */
const ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";

export type ChannelRow = {
  channel: ChannelName; bot: string; secret: string; iv: string; ct: string;
  chat: string | null; code: string | null; code_expires: string | null; last_update: number;
};
export type Pending = { id: string; channel: ChannelName; text: string; at: string; due: number; state: "waiting" | "local" | "cloud" };

export function migrateChannels(sql: Sql): void {
  sql.exec(`CREATE TABLE IF NOT EXISTS channels (
    channel TEXT PRIMARY KEY, bot TEXT NOT NULL, secret TEXT NOT NULL, iv TEXT NOT NULL, ct TEXT NOT NULL,
    chat TEXT, code TEXT, code_expires TEXT, last_update INTEGER NOT NULL DEFAULT 0, at TEXT NOT NULL)`);
  sql.exec(`CREATE TABLE IF NOT EXISTS chat_pending (id TEXT PRIMARY KEY, channel TEXT NOT NULL, text TEXT NOT NULL, at TEXT NOT NULL, due INTEGER NOT NULL, state TEXT NOT NULL)`);
}

export function getChannel(sql: Sql, channel: ChannelName): ChannelRow | null {
  return sql.exec<ChannelRow>(`SELECT * FROM channels WHERE channel = ?`, channel)[0] ?? null;
}

/** A new token is a new bot: the paired chat and any code are dropped. */
export function putChannel(sql: Sql, channel: ChannelName, bot: string, secret: string, sealed: Sealed, now: Date): void {
  sql.exec(`DELETE FROM channels WHERE channel = ?`, channel);
  sql.exec(`INSERT INTO channels (channel, bot, secret, iv, ct, at) VALUES (?, ?, ?, ?, ?, ?)`, channel, bot, secret, sealed.iv, sealed.ct, now.toISOString());
}

export function dropChannel(sql: Sql, channel: ChannelName): boolean {
  sql.exec(`DELETE FROM chat_pending WHERE channel = ?`, channel);
  return sql.exec(`DELETE FROM channels WHERE channel = ? RETURNING channel`, channel).length > 0;
}

export function newCode(sql: Sql, channel: ChannelName, now: Date, random: (n: number) => Uint8Array = (n) => crypto.getRandomValues(new Uint8Array(n))): string {
  const code = Array.from(random(6), (b) => ALPHABET[b % ALPHABET.length]).join("");
  sql.exec(`UPDATE channels SET code = ?, code_expires = ? WHERE channel = ?`, code, new Date(now.getTime() + CODE_MS).toISOString(), channel);
  return code;
}

/** The code is used once. Pairing replaces any chat paired before. */
export function pairChat(sql: Sql, channel: ChannelName, chat: string): void {
  sql.exec(`UPDATE channels SET chat = ?, code = NULL, code_expires = NULL WHERE channel = ?`, chat, channel);
}

/** False for an update already seen. Telegram sends one again when the answer to it was slow. */
export function firstSight(sql: Sql, channel: ChannelName, update: number): boolean {
  return sql.exec(`UPDATE channels SET last_update = ? WHERE channel = ? AND last_update < ? RETURNING channel`, update, channel, update).length > 0;
}

export function stateOf(row: ChannelRow | null, channel: ChannelName, now: Date): ChannelState {
  const live = !!row?.code && !!row.code_expires && Date.parse(row.code_expires) > now.getTime();
  return { channel, bot: row?.bot ?? null, paired: !!row?.chat, code: live ? row!.code : null, codeExpiresAt: live ? row!.code_expires : null };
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
