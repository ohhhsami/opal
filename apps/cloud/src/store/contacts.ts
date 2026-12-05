// What the Hub keeps about the people a hatchling may message: who they are, how to reach them, what was said,
// and the messages waiting for the owner's yes. Design: plan/30-reaching-others.md.
import { INVITE_MS, MESSAGE_WAIT_MS, shortId, type ChannelName, type ContactLine, type OutMessage } from "@egg/schema";
import type { Sql } from "./sql.ts";

/** No 0, O, 1, I or L, so a code read off a screen is typed right. Eight of them: an invite lives a week. */
const ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
const KEPT_LINES = 40;

export type ContactRow = {
  id: string; name: string; channel: ChannelName; address: string | null; always: number;
  invite: string | null; invite_expires: string | null; ref: string | null; at: string;
  /** Their profile picture as a data URL, where the platform gives one. */
  picture: string | null;
};
/** `done_at` is when it was sent, refused or failed. */
type OutRow = { id: string; contact: string; hatchling: string; text: string; at: string; expires_at: string; status: OutMessage["status"]; note: string | null; done_at: string | null };

export function migrateContacts(sql: Sql): void {
  sql.exec(`CREATE TABLE IF NOT EXISTS contacts (
    id TEXT PRIMARY KEY, name TEXT NOT NULL, channel TEXT NOT NULL, address TEXT, always INTEGER NOT NULL DEFAULT 0,
    invite TEXT, invite_expires TEXT, ref TEXT, at TEXT NOT NULL)`);
  sql.exec(`CREATE UNIQUE INDEX IF NOT EXISTS contacts_name ON contacts (lower(name))`);
  sql.exec(`CREATE TABLE IF NOT EXISTS contact_lines (seq INTEGER PRIMARY KEY AUTOINCREMENT, contact TEXT NOT NULL, at TEXT NOT NULL, dir TEXT NOT NULL, text TEXT NOT NULL)`);
  sql.exec(`CREATE TABLE IF NOT EXISTS outgoing (
    id TEXT PRIMARY KEY, contact TEXT NOT NULL, hatchling TEXT NOT NULL, text TEXT NOT NULL, at TEXT NOT NULL,
    expires_at TEXT NOT NULL, status TEXT NOT NULL, note TEXT)`);
  sql.exec(`CREATE TABLE IF NOT EXISTS people_meta (k TEXT PRIMARY KEY, v TEXT NOT NULL)`);
  sql.exec(`CREATE TABLE IF NOT EXISTS correspondence(seq INTEGER PRIMARY KEY AUTOINCREMENT,contact TEXT NOT NULL,channel TEXT NOT NULL,account TEXT NOT NULL,address TEXT NOT NULL,message TEXT NOT NULL,at TEXT NOT NULL,text TEXT NOT NULL,direction TEXT NOT NULL DEFAULT 'in', UNIQUE(channel,account,address,message))`);
  sql.exec(`CREATE TABLE IF NOT EXISTS correspondence_targets(seq INTEGER PRIMARY KEY, conversation TEXT NOT NULL, route TEXT NOT NULL)`);
  sql.exec(`CREATE TABLE IF NOT EXISTS outgoing_targets(id TEXT PRIMARY KEY, receipt INTEGER NOT NULL)`);
  // Earlier workers retained a short history. Only import lines with a known contact.
  if (!getMeta(sql,"correspondence-imported")) {
    sql.exec(`INSERT OR IGNORE INTO correspondence(contact,channel,account,address,message,at,text)
      SELECT c.id,c.channel,ch.bot,c.address,'legacy:'||l.seq,l.at,l.text FROM contact_lines l JOIN contacts c ON c.id=l.contact JOIN channels ch ON ch.channel=c.channel
      WHERE l.dir='in' AND c.address IS NOT NULL`);
    setMeta(sql,"correspondence-imported",sql.exec("SELECT 1 FROM contact_lines LIMIT 1").length?"partial":"new");
  }
  // Added after the tables were first made.
  for (const ddl of [`ALTER TABLE contacts ADD COLUMN picture TEXT`, `ALTER TABLE outgoing ADD COLUMN done_at TEXT`]) {
    try { sql.exec(ddl); } catch { /* It is there. */ }
  }
}

export function setPicture(sql: Sql, id: string, picture: string | null): void {
  sql.exec(`UPDATE contacts SET picture = ? WHERE id = ?`, picture, id);
}

export const getMeta = (sql: Sql, k: string): string | null => sql.exec<{ v: string }>(`SELECT v FROM people_meta WHERE k = ?`, k)[0]?.v ?? null;
export function setMeta(sql: Sql, k: string, v: string): void {
  sql.exec(`INSERT INTO people_meta (k, v) VALUES (?, ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v`, k, v);
}

export const listContacts = (sql: Sql): ContactRow[] => sql.exec<ContactRow>(`SELECT * FROM contacts ORDER BY lower(name)`);
export const getContact = (sql: Sql, id: string): ContactRow | null => sql.exec<ContactRow>(`SELECT * FROM contacts WHERE id = ?`, id)[0] ?? null;

/** By id, or by name in any case. */
export function findContact(sql: Sql, to: string): ContactRow | null {
  const name = to.trim();
  return sql.exec<ContactRow>(`SELECT * FROM contacts WHERE id = ? OR lower(name) = lower(?)`, name, name)[0] ?? null;
}

export const nameTaken = (sql: Sql, name: string, except = ""): boolean =>
  sql.exec(`SELECT 1 FROM contacts WHERE lower(name) = lower(?) AND id != ?`, name.trim(), except).length > 0;

export function addContact(sql: Sql, c: { name: string; channel: ChannelName; address: string | null; always: boolean }, now: Date): ContactRow {
  const id = `ct_${shortId()}`;
  sql.exec(`INSERT INTO contacts (id, name, channel, address, always, at) VALUES (?, ?, ?, ?, ?, ?)`, id, c.name.trim(), c.channel, c.address, c.always ? 1 : 0, now.toISOString());
  return getContact(sql, id)!;
}

/** A new channel or address is a new way to reach them: what reached them before is dropped. */
export function updateContact(sql: Sql, id: string, c: { name: string; channel: ChannelName; address: string | null; always: boolean }): ContactRow | null {
  const was = getContact(sql, id);
  if (!was) return null;
  const moved = was.channel !== c.channel || (c.address !== null && c.address !== was.address);
  if (moved) { sql.exec("DELETE FROM correspondence WHERE contact=?",id); sql.exec("DELETE FROM contact_lines WHERE contact=?",id); }
  const address = moved ? c.address : (c.address ?? was.address);
  sql.exec(`UPDATE contacts SET name = ?, channel = ?, address = ?, always = ?, ref = ?, invite = ?, invite_expires = ?, picture = ? WHERE id = ?`,
    c.name.trim(), c.channel, address, c.always ? 1 : 0, moved ? null : was.ref, moved ? null : was.invite, moved ? null : was.invite_expires, moved ? null : was.picture, id);
  return getContact(sql, id);
}

export function dropContact(sql: Sql, id: string): boolean {
  sql.exec("DELETE FROM correspondence WHERE contact=?",id);
  sql.exec(`DELETE FROM contact_lines WHERE contact = ?`, id);
  sql.exec(`UPDATE outgoing SET status = 'denied', note = 'Contact removed' WHERE contact = ? AND status = 'waiting'`, id);
  return sql.exec(`DELETE FROM contacts WHERE id = ? RETURNING id`, id).length > 0;
}

export function setAlways(sql: Sql, id: string): void {
  sql.exec(`UPDATE contacts SET always = 1 WHERE id = ?`, id);
}

export function newInvite(sql: Sql, id: string, now: Date, random: (n: number) => Uint8Array = (n) => crypto.getRandomValues(new Uint8Array(n))): string {
  const code = Array.from(random(8), (b) => ALPHABET[b % ALPHABET.length]).join("");
  sql.exec(`UPDATE contacts SET invite = ?, invite_expires = ? WHERE id = ?`, code, new Date(now.getTime() + INVITE_MS).toISOString(), id);
  return code;
}

export const liveInvite = (c: ContactRow, now: Date): boolean => !!c.invite && !!c.invite_expires && Date.parse(c.invite_expires) > now.getTime();

/** The contact whose live invite this is, on this channel. */
export function byInvite(sql: Sql, channel: ChannelName, code: string, now: Date): ContactRow | null {
  const c = sql.exec<ContactRow>(`SELECT * FROM contacts WHERE channel = ? AND invite = ?`, channel, code.toUpperCase())[0];
  return c && liveInvite(c, now) ? c : null;
}

export const byChat = (sql: Sql, channel: ChannelName, chat: string): ContactRow | null =>
  sql.exec<ContactRow>(`SELECT * FROM contacts WHERE channel = ? AND address = ?`, channel, chat)[0] ?? null;

/** An invite is used once. The chat it came from is how to reach them from now on. */
export function joinContact(sql: Sql, id: string, chat: string, ref: Record<string, string>): void {
  sql.exec(`UPDATE contacts SET address = ?, ref = ?, invite = NULL, invite_expires = NULL WHERE id = ?`, chat, JSON.stringify(ref), id);
}

export function setContactRef(sql: Sql, id: string, ref: Record<string, string>): void {
  sql.exec(`UPDATE contacts SET ref = ? WHERE id = ?`, JSON.stringify(ref), id);
}

export function addLine(sql: Sql, contact: string, dir: ContactLine["dir"], text: string, now: Date): void {
  sql.exec(`INSERT INTO contact_lines (contact, at, dir, text) VALUES (?, ?, ?, ?)`, contact, now.toISOString(), dir, text.slice(0, 4000));
  sql.exec(`DELETE FROM contact_lines WHERE contact = ? AND seq NOT IN (SELECT seq FROM contact_lines WHERE contact = ? ORDER BY seq DESC LIMIT ?)`, contact, contact, KEPT_LINES);
}

export function lines(sql: Sql, contact: string, limit = KEPT_LINES): ContactLine[] {
  return sql.exec<ContactLine>(`SELECT at, dir, text FROM contact_lines WHERE contact = ? ORDER BY seq DESC LIMIT ?`, contact, limit).reverse();
}

export const hasWritten = (sql: Sql, contact: string): boolean => sql.exec(`SELECT 1 FROM contact_lines WHERE contact = ? AND dir = 'out' LIMIT 1`, contact).length > 0;

export function addOut(sql: Sql, o: { id?: string; contact: string; hatchling: string; text: string }, now: Date): OutRow {
  const row: OutRow = { id: o.id ?? `ms_${shortId()}`, contact: o.contact, hatchling: o.hatchling, text: o.text, at: now.toISOString(), expires_at: new Date(now.getTime() + MESSAGE_WAIT_MS).toISOString(), status: "waiting", note: null, done_at: null };
  sql.exec(`INSERT INTO outgoing (id, contact, hatchling, text, at, expires_at, status) VALUES (?, ?, ?, ?, ?, ?, ?)`, row.id, row.contact, row.hatchling, row.text, row.at, row.expires_at, row.status);
  return row;
}

export const getOut = (sql: Sql, id: string): OutRow | null => sql.exec<OutRow>(`SELECT * FROM outgoing WHERE id = ?`, id)[0] ?? null;

export function setOut(sql: Sql, id: string, status: OutMessage["status"], text: string, note: string | null, now: Date): void {
  sql.exec(`UPDATE outgoing SET status = ?, text = ?, note = ?, done_at = ? WHERE id = ?`, status, text, note, now.toISOString(), id);
}

/** Messages sent in the last `ms`, newest first: the room shows the hatchling in its booth a little longer. */
export const recentOut = (sql: Sql, now: Date, ms: number): OutRow[] =>
  sql.exec<OutRow>(`SELECT * FROM outgoing WHERE status = 'sent' AND done_at > ? ORDER BY done_at DESC`, new Date(now.getTime() - ms).toISOString());

/** Moves a waiting message to `status` only if it is still waiting. False when it was answered already. */
export const claimOut = (sql: Sql, id: string, status: OutMessage["status"], now?: Date): boolean =>
  sql.exec(`UPDATE outgoing SET status = ?, done_at = ? WHERE id = ? AND status = 'waiting' RETURNING id`, status, now?.toISOString() ?? null, id).length > 0;

/** Closes what waited too long, and forgets what is a week old. */
export function expireOut(sql: Sql, now: Date): void {
  sql.exec(`UPDATE outgoing SET status = 'expired' WHERE status = 'waiting' AND expires_at <= ?`, now.toISOString());
  sql.exec(`DELETE FROM outgoing WHERE length(id)<27 AND at < ?`, new Date(now.getTime() - 7 * 24 * 3600_000).toISOString());
}

export const waitingOut = (sql: Sql): OutRow[] => sql.exec<OutRow>(`SELECT * FROM outgoing WHERE status = 'waiting' ORDER BY at`);

/** Messages that left in the last day, from every hatchling. */
export const sentToday = (sql: Sql, now: Date): number =>
  sql.exec<{ n: number }>(`SELECT COUNT(*) AS n FROM outgoing WHERE status IN ('sent','unknown') AND at > ?`, new Date(now.getTime() - 24 * 3600_000).toISOString())[0]?.n ?? 0;

export type { OutRow };
