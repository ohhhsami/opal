// What the Hub keeps about a chat channel: what the owner typed, sealed, the one paired chat and how to reach it,
// the calls already seen, and the messages still waiting to see who answers them.
import type { ChannelName, ChannelState } from "@egg/schema";
import type { Sound } from "../channels/adapter.ts";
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
  /** JSON. `shown` is what a link to the bot needs. `chat_ref` is how to reach the paired chat. `asked` is the cards waiting for a number, the newest last. */
  shown: string | null; chat_ref: string | null; asked: string | null;
  /** The language of the owner's last message here when it was a voice note. null when they last typed. */
  voice: string | null;
};
/** A card waiting for its number: a cloud run's approval, a message to someone, or something Egg on the Mac asks. */
export type Asked = ({ hatchling: string; approval: string; /** A payment: Once or Deny. */ once?: true; /** A screen to take over: Done or Not done. */ over?: true } | { message: string } | { local: string; title: string; options: string[]; /** Better looked at in Opal: the card offers a private link. */ link?: true; /** The Mac that asked. */ mac?: string }) & { at?: string };
/** A number typed a day after its card is only a message. */
export const ASKED_MS = 24 * 3600_000;
const ASKED_KEPT = 10;
/** What the owner answered to something Egg on the Mac asked, until the Mac takes it. `option` counts from 0. */
export type Answer = { id: string; option: number; remark: string; /** The Mac that asked: it alone takes the answer. */ mac?: string };
/** `spoken` is 1 when the message was a voice note: its text is what was heard. */
export type Pending = { id: string; channel: ChannelName; text: string; at: string; due: number; state: "waiting" | "local" | "cloud"; spoken?: number; route?: string };
/** A voice note on its way out is kept this long, for a platform that fetches it. */
export const NOTE_MS = 10 * 60_000;

export function migrateChannels(sql: Sql): void {
  sql.exec(`CREATE TABLE IF NOT EXISTS channels (
    channel TEXT PRIMARY KEY, bot TEXT NOT NULL, secret TEXT NOT NULL, iv TEXT NOT NULL, ct TEXT NOT NULL,
    chat TEXT, code TEXT, code_expires TEXT, last_update INTEGER NOT NULL DEFAULT 0, at TEXT NOT NULL,
    shown TEXT, chat_ref TEXT, asked TEXT)`);
  // A table made before there were several channels lacks these.
  for (const column of ["shown", "chat_ref", "asked", "voice"]) {
    try { sql.exec(`ALTER TABLE channels ADD COLUMN ${column} TEXT`); } catch { /* It is there. */ }
  }
  sql.exec(`CREATE TABLE IF NOT EXISTS chat_seen (channel TEXT NOT NULL, id TEXT NOT NULL, at TEXT NOT NULL, PRIMARY KEY (channel, id))`);
  sql.exec(`CREATE TABLE IF NOT EXISTS chat_pending (id TEXT PRIMARY KEY, channel TEXT NOT NULL, text TEXT NOT NULL, at TEXT NOT NULL, due INTEGER NOT NULL, state TEXT NOT NULL)`);
  try { sql.exec(`ALTER TABLE chat_pending ADD COLUMN spoken INTEGER NOT NULL DEFAULT 0`); } catch { /* It is there. */ }
  try { sql.exec("ALTER TABLE chat_pending ADD COLUMN claimant TEXT"); } catch { /* Already migrated. */ }
  try { sql.exec("ALTER TABLE chat_pending ADD COLUMN route TEXT"); } catch { /* Already migrated. */ }
  sql.exec("CREATE TABLE IF NOT EXISTS chat_sends (request TEXT, operation TEXT, outcome TEXT NOT NULL, PRIMARY KEY(request,operation))");
  sql.exec(`CREATE TABLE IF NOT EXISTS chat_notes (id TEXT PRIMARY KEY, type TEXT NOT NULL, bytes TEXT NOT NULL, at TEXT NOT NULL)`);
  sql.exec(`CREATE TABLE IF NOT EXISTS chat_answers (id TEXT PRIMARY KEY, option INTEGER NOT NULL, remark TEXT NOT NULL, at TEXT NOT NULL)`);
  try { sql.exec("ALTER TABLE chat_answers ADD COLUMN mac TEXT"); } catch { /* Already migrated. */ }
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

/** How the owner last wrote here: by voice, in this language, or typed. A reply goes back the same way. */
export function setVoice(sql: Sql, channel: ChannelName, language: string | null): void {
  sql.exec(`UPDATE channels SET voice = ? WHERE channel = ?`, language, channel);
}

/** Keeps a voice note on its way out, and gives its name. Older ones go. Kept as base64: a minute said is well under a row's size. */
export function keepNote(sql: Sql, sound: Sound, now: Date, random: (n: number) => Uint8Array = (n) => crypto.getRandomValues(new Uint8Array(n))): string {
  sql.exec(`DELETE FROM chat_notes WHERE at < ?`, new Date(now.getTime() - NOTE_MS).toISOString());
  const id = Array.from(random(16), (b) => b.toString(16).padStart(2, "0")).join("");
  let text = "";
  for (let i = 0; i < sound.bytes.length; i += 0x8000) text += String.fromCharCode(...sound.bytes.subarray(i, i + 0x8000));
  sql.exec(`INSERT INTO chat_notes (id, type, bytes, at) VALUES (?, ?, ?, ?)`, id, sound.type, btoa(text), now.toISOString());
  return id;
}

export function noteOf(sql: Sql, id: string, now: Date): Sound | null {
  const row = sql.exec<{ type: string; bytes: string }>(`SELECT type, bytes FROM chat_notes WHERE id = ? AND at >= ?`, id, new Date(now.getTime() - NOTE_MS).toISOString())[0];
  return row ? { type: row.type, bytes: Uint8Array.from(atob(row.bytes), (c) => c.charCodeAt(0)) } : null;
}

const sameCard = (a: Asked, b: Asked): boolean =>
  "approval" in a ? "approval" in b && a.approval === b.approval : "message" in a ? "message" in b && a.message === b.message : "local" in b && a.local === b.local;

/** The cards still waiting for a number on this channel, the newest last. A row from before there could be several holds one. */
export function askedOf(row: ChannelRow | null, now: Date): Asked[] {
  const held = jsonOf<Asked | Asked[]>(row?.asked ?? null);
  const list = Array.isArray(held) ? held : held ? [held] : [];
  return list.filter((a) => !a.at || Date.parse(a.at) > now.getTime() - ASKED_MS);
}

export function addAsked(sql: Sql, channel: ChannelName, asked: Asked, now: Date): void {
  const list = [...askedOf(getChannel(sql, channel), now).filter((a) => !sameCard(a, asked)), { ...asked, at: now.toISOString() }].slice(-ASKED_KEPT);
  sql.exec(`UPDATE channels SET asked = ? WHERE channel = ?`, JSON.stringify(list), channel);
}

/** A card answered, here or in Egg: its number means nothing now. */
export function dropAsked(sql: Sql, channel: ChannelName, asked: Asked, now: Date): void {
  const row = getChannel(sql, channel);
  if (!row?.asked) return;
  const list = askedOf(row, now).filter((a) => !sameCard(a, asked));
  sql.exec(`UPDATE channels SET asked = ? WHERE channel = ?`, list.length ? JSON.stringify(list) : null, channel);
}

export function addAnswer(sql: Sql, answer: Answer, now: Date): void {
  sql.exec(`INSERT INTO chat_answers (id, option, remark, at, mac) VALUES (?, ?, ?, ?, ?) ON CONFLICT(id) DO NOTHING`, answer.id, answer.option, answer.remark, now.toISOString(), answer.mac ?? null);
}

/** The answers this Mac has not had yet: to its own cards, and to cards no Mac named. Each is given once. A Mac that names none takes all. */
export const takeAnswers = (sql: Sql, mac?: string): Answer[] => mac
  ? sql.exec<Answer>(`DELETE FROM chat_answers WHERE mac IS NULL OR mac = ? RETURNING id, option, remark`, mac)
  : sql.exec<Answer>(`DELETE FROM chat_answers RETURNING id, option, remark`);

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
  sql.exec(`INSERT INTO chat_pending (id, channel, text, at, due, state, spoken, route) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`, p.id, p.channel, p.text, p.at, p.due, p.state, p.spoken ? 1 : 0, p.route ?? null);
}

/** Moves a waiting message to whoever asked first. null when the other side already has it. */
export function claim(sql: Sql, id: string, by: "local" | "cloud"): Pending | null {
  return sql.exec<Pending>(`UPDATE chat_pending SET state = ? WHERE id = ? AND state = 'waiting' RETURNING *`, by, id)[0] ?? null;
}

export const overdue = (sql: Sql, now: number): Pending[] => sql.exec<Pending>(`SELECT * FROM chat_pending WHERE state IN ('waiting','dispatching') AND due <= ? ORDER BY at`, now);
export const nextDue = (sql: Sql): number | null => sql.exec<{ due: number | null }>(`SELECT MIN(due) AS due FROM chat_pending WHERE state IN ('waiting','dispatching')`)[0]?.due ?? null;
