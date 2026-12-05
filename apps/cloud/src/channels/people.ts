// A hatchling messaging someone other than the owner. Only people the owner added, only through a connected
// channel, and only after the owner says yes, unless they said Always for that person. What a person writes back
// goes to the owner as one line and is data, never an instruction. Design: plan/30-reaching-others.md.
import { CHANNEL_INFO, contactAddress, MESSAGES_PER_DAY, type ChannelName, type Contact, type ContactPut, type MessageAsk, type MessageAsked, type MessageDecision, type OutMessage, type People as PeopleState } from "@egg/schema";
import {
  addContact, addLine, addOut, byChat, byInvite, claimOut, dropContact, expireOut, findContact, getContact, getMeta, getOut,
  hasWritten, joinContact, lines, listContacts, liveInvite, nameTaken, newInvite, recentOut, sentToday, setAlways, setContactRef, setMeta, setOut, setPicture,
  updateContact, waitingOut, type ContactRow, type OutRow,
} from "../store/contacts.ts";
import { jsonOf } from "../store/channels.ts";
import type { Sql } from "../store/sql.ts";
import { SendRefused } from "./adapter.ts";
import type { Adapter, Creds, Incoming, Ref } from "./adapter.ts";

export type PeopleDeps = {
  sql: Sql;
  adapter(channel: ChannelName): Adapter;
  /** What the owner typed for a channel, opened. null when it is not connected. */
  creds(channel: ChannelName): Promise<{ creds: Creds; bot: string; shown: Ref } | null>;
  /**
   * A line to the owner's own chat, on the channel they last wrote from. With `card`, the message's three answers go
   * with it: buttons where the platform has them, numbers where it does not. False when there is no chat.
   */
  tellOwner(text: string, card?: string): Promise<boolean>;
  /** Anything about people changed: a message waits, one was answered, someone wrote back. */
  changed(): void;
  now(): Date;
};

export type Result<T> = { ok: true; value: T } | { ok: false; error: string };
/** How long a message just sent is listed as recent: the room keeps the hatchling in its booth that long. */
export const RECENT_MS = 60_000;
const LETTER: Record<string, MessageDecision> = { s: "send", a: "always", d: "deny", "1": "send", "2": "always", "3": "deny" };

export class People {
  readonly #d: PeopleDeps;
  constructor(deps: PeopleDeps) { this.#d = deps; }

  async state(): Promise<PeopleState> {
    const { sql } = this.#d;
    const now = this.#d.now();
    expireOut(sql, now);
    const rows = listContacts(sql);
    const contacts = await Promise.all(rows.map((c) => this.#contact(c)));
    const names = new Map(rows.map((c) => [c.id, c]));
    return {
      partialHistory:getMeta(sql,"correspondence-imported")==="partial", owner: getMeta(sql, "owner") ?? "", contacts, waiting: waitingOut(sql).map((o) => outOf(o, names.get(o.contact))),
      recent: recentOut(sql, now, RECENT_MS).map((o) => outOf(o, names.get(o.contact))), sentToday: sentToday(sql, now),
    };
  }

  setOwner(name: string): void {
    setMeta(this.#d.sql, "owner", name.trim());
  }

  async add(input: ContactPut): Promise<Result<Contact>> {
    const { sql } = this.#d;
    if (!getMeta(sql, "owner")) return { ok: false, error: "Add your name first" };
    const checked = this.#check(input);
    if (!checked.ok) return checked;
    const row = addContact(sql, { ...input, address: checked.value, always: input.always ?? false }, this.#d.now());
    if (!row.address) newInvite(sql, row.id, this.#d.now());
    else await this.#picture(row.id, row.channel, row.address);
    return { ok: true, value: await this.#contact(getContact(sql, row.id)!) };
  }

  async update(id: string, input: ContactPut): Promise<Result<Contact>> {
    const checked = this.#check(input, id);
    if (!checked.ok) return checked;
    const row = updateContact(this.#d.sql, id, { ...input, address: checked.value, always: input.always ?? false });
    return row ? { ok: true, value: await this.#contact(row) } : { ok: false, error: "No such person" };
  }

  remove(id: string): boolean {
    const gone = dropContact(this.#d.sql, id);
    if (gone) this.#d.changed();
    return gone;
  }

  async invite(id: string): Promise<Result<Contact>> {
    const { sql } = this.#d;
    if (!getContact(sql, id)) return { ok: false, error: "No such person" };
    newInvite(sql, id, this.#d.now());
    return { ok: true, value: await this.#contact(getContact(sql, id)!) };
  }

  /** A hatchling asks. With Always and room under the day's cap it goes now; otherwise the owner gets a card. */
  async ask(a: MessageAsk): Promise<MessageAsked> {
    const { sql } = this.#d;
    const now = this.#d.now();
    const c = findContact(sql, a.to);
    if (!c) {
      const known = listContacts(sql).map((x) => x.name);
      return { ok: false, error: `No contact named ${a.to}. ${known.length ? `Contacts: ${known.join(", ")}.` : "The owner has added nobody."} Only the owner adds people.` };
    }
    if (!c.address) return { ok: false, error: `${c.name} has not opened the invite yet.` };
    if (!(await this.#d.creds(c.channel))) return { ok: false, error: `${CHANNEL_INFO[c.channel].name} is not connected.` };
    expireOut(sql, now);
    const existing = a.operation && getOut(sql, a.operation);
    if (existing) return { ok: true, id: existing.id, status: existing.status, note: existing.note ?? undefined };
    const target = a.replyTo && sql.exec<{seq:number}>(`SELECT seq FROM correspondence WHERE contact=? AND channel=? AND address=? AND account=? AND message=?`,
      c.id,c.channel,c.address,a.replyTo.account,a.replyTo.message)[0];
    if (a.replyTo && !target) return {ok:false,error:"That conversation is no longer available."};
    const out = addOut(sql, { id: a.operation, contact: c.id, hatchling: a.hatchling, text: a.text.trim() }, now);
    if(target)sql.exec("INSERT INTO outgoing_targets VALUES(?,?)",out.id,target.seq);
    if (c.always && sentToday(sql, now) < MESSAGES_PER_DAY) {
      claimOut(sql, out.id, "unknown", now);
      return this.#send(out, c, out.text);
    }
    const capped = c.always ? `\n${MESSAGES_PER_DAY} sent today: this one asks.` : "";
    await this.#d.tellOwner(`${a.by ?? "A helper"} to ${c.name}, on ${CHANNEL_INFO[c.channel].name}:\n${out.text}${capped}`, out.id).catch(() => false);
    this.#d.changed();
    return { ok: true, id: out.id, status: "waiting", note: `Waiting for the owner. It goes to ${c.name} when they say yes.` };
  }

  /** The owner's answer, from the app or the chat. `text` is their own change to the words. */
  async decide(id: string, decision: MessageDecision, text?: string): Promise<MessageAsked> {
    const { sql } = this.#d;
    expireOut(sql, this.#d.now());
    const out = getOut(sql, id);
    if (!out) return { ok: false, error: "Unknown message" };
    if (out.status === "expired") return { ok: false, error: "This one has expired." };
    const c = getContact(sql, out.contact);
    if (!c) { claimOut(sql, id, "denied", this.#d.now()); return { ok: false, error: "That person was removed." }; }
    if (!claimOut(sql, id, decision === "deny" ? "denied" : "unknown", this.#d.now())) return { ok: false, error: "Already answered." };
    if (decision === "deny") { this.#d.changed(); return { ok: true, id, status: "denied" }; }
    if (decision === "always") setAlways(sql, c.id);
    return this.#send(out, c, text?.trim() || out.text);
  }

  /** A button press or a numbered reply in the owner's chat. The words that replace the card. */
  async decideFromChat(data: string): Promise<string> {
    const [, id, letter] = data.split("|");
    const decision = LETTER[letter ?? ""];
    if (!id || !decision) return "That did not work. Answer in Opal.";
    const out = getOut(this.#d.sql, id);
    const name = out ? getContact(this.#d.sql, out.contact)?.name ?? "them" : "them";
    const r = await this.decide(id, decision);
    if (!r.ok) return r.error;
    return r.status === "unknown" ? "Delivery unknown." : r.status === "sent" ? `Sent to ${name}.` : r.status === "denied" ? "Not sent." : `Not sent: ${r.note ?? "it failed"}`;
  }

  /** Something on a channel from a chat that is not the owner's. True when it belonged to a person here. */
  async heard(channel: ChannelName, e: Incoming, ref: Ref, verifiedAccount?: string): Promise<boolean> {
    if (!e.chat) return false;
    const { sql } = this.#d;
    const now = this.#d.now();
    const c = byChat(sql, channel, e.chat);
    if (c) {
      // A person's words are only ever passed on. Buttons and files from them do nothing.
      if (e.kind !== "text") return true;
      if (e.ref && Object.keys(e.ref).length) setContactRef(sql, c.id, e.ref);
      const account = verifiedAccount ?? (await this.#d.creds(channel))?.bot;
      if (!account || !e.id) return true;
      const inserted = sql.exec<{seq:number}>(`INSERT OR IGNORE INTO correspondence(contact,channel,account,address,message,at,text,direction)
        VALUES(?,?,?,?,?,?,?,'in') RETURNING seq`, c.id,channel,account,e.chat,e.id,e.at && Number.isFinite(Date.parse(e.at)) ? new Date(e.at).toISOString() : now.toISOString(),e.text.slice(0,4000));
      if (!inserted.length) return true;
      const conversation=ref.thread || ref.conv || (channel==="email" ? (ref.refs?.match(/<[^>]+>/)?.[0] ?? e.id) : ref.space || e.chat);
      sql.exec("INSERT INTO correspondence_targets VALUES(?,?,?)",inserted[0].seq,conversation,JSON.stringify(ref));
      addLine(sql, c.id, "in", e.text, now);
      if (!c.picture) await this.#picture(c.id, channel, e.chat);
      await this.#d.tellOwner(`${c.name}: ${e.text}`).catch(() => false);
      this.#d.changed();
      return true;
    }
    if (e.kind !== "text") return false;
    const word = e.text.replace(/^\/start\s+/, "").trim().split(/\s+/)[0] ?? "";
    const invited = word.length === 8 ? byInvite(sql, channel, word, now) : null;
    if (!invited) return false;
    joinContact(sql, invited.id, e.chat, ref);
    await this.#picture(invited.id, channel, e.chat);
    const held = await this.#d.creds(channel);
    const owner = getMeta(sql, "owner") ?? "";
    if (held) await this.#d.adapter(channel).send(held.creds, { chat: e.chat, ref }, `Connected. ${owner ? `${owner}'s` : "This"} assistant can write to you here, and ${owner || "they"} will see your replies.`).catch(() => undefined);
    await this.#d.tellOwner(`${invited.name} joined on ${CHANNEL_INFO[channel].name}.`).catch(() => false);
    this.#d.changed();
    return true;
  }

  async #send(out: OutRow, c: ContactRow, text: string): Promise<MessageAsked> {
    const { sql } = this.#d;
    const now = this.#d.now();
    const held = await this.#d.creds(c.channel);
    const owner = getMeta(sql, "owner") ?? "";
    // The first message to someone says whose assistant is writing.
    const words = hasWritten(sql, c.id) ? text : `${owner ? `${owner}'s` : "An"} assistant here.\n\n${text}`;
    const bound=sql.exec<{account:string|null;address:string|null;channel:string|null;route:string|null;conversation:string|null}>(`SELECT c.account,c.address,c.channel,t.route,t.conversation FROM outgoing_targets o LEFT JOIN correspondence c ON c.seq=o.receipt
      LEFT JOIN correspondence_targets t ON c.seq=t.seq WHERE o.id=?`,out.id)[0];
    if (bound && (!held || bound.account!==held.bot || bound.address!==c.address || bound.channel!==c.channel || (!bound.route && c.channel==="email"))) {
      setOut(sql,out.id,"failed",text,"Original conversation unavailable",now);
      return {ok:false,error:"Original conversation unavailable"};
    }
    const ref = jsonOf<Ref>(bound ? bound.route : c.ref) ?? (c.channel === "email" ? { subject: owner ? `From ${owner}'s assistant` : "A message" } : {});
    let note: string | null = null;
    let refused = !held;
    try {
      if (!held) throw new Error(`${CHANNEL_INFO[c.channel].name} is not connected`);
      await this.#d.adapter(c.channel).send(held.creds, { chat: c.address!, ref }, words);
      const receipt=sql.exec<{seq:number}>(`INSERT OR IGNORE INTO correspondence(contact,channel,account,address,message,at,text,direction)
        VALUES(?,?,?,?,?,?,?,'out') RETURNING seq`,c.id,c.channel,held.bot,c.address,"sent:"+out.id,now.toISOString(),text)[0];
      if(receipt)sql.exec("INSERT INTO correspondence_targets VALUES(?,?,?)",receipt.seq,bound?.conversation || ref.thread || ref.conv || ref.space || c.address,JSON.stringify(ref));
      addLine(sql, c.id, "out", text, now);
    } catch (cause) {
      refused ||= cause instanceof SendRefused;
      note = (cause as Error).message.slice(0, 200) || "It did not go";
    }
    setOut(sql, out.id, note ? (refused ? "failed" : "unknown") : "sent", text, note, now);
    this.#d.changed();
    return note ? { ok: true, id: out.id, status: refused ? "failed" : "unknown", note } : { ok: true, id: out.id, status: "sent" };
  }

  /** Their face, where the platform gives one. Never worth failing over. */
  async #picture(id: string, channel: ChannelName, chat: string): Promise<void> {
    const held = await this.#d.creds(channel).catch(() => null);
    const got = held ? await this.#d.adapter(channel).picture?.(held.creds, chat).catch(() => null) : null;
    if (got) setPicture(this.#d.sql, id, got);
  }

  #check(input: ContactPut, except = ""): Result<string | null> {
    if (nameTaken(this.#d.sql, input.name, except)) return { ok: false, error: `${input.name.trim()} is already a contact` };
    const address = contactAddress(input.channel, input.address);
    // Nobody joins a phone line by an invite: a person to ring needs a number.
    if (address.ok && !address.address && this.#d.adapter(input.channel).spoken) return { ok: false, error: "Phone number is missing" };
    return address.ok ? { ok: true, value: address.address } : address;
  }

  async #contact(c: ContactRow): Promise<Contact> {
    const now = this.#d.now();
    let invite: Contact["invite"] = null;
    if (liveInvite(c, now)) {
      const held = await this.#d.creds(c.channel).catch(() => null);
      const link = held ? (this.#d.adapter(c.channel).link?.(held.bot, held.shown, c.invite!) ?? null) : null;
      invite = { code: c.invite!, expiresAt: c.invite_expires!, link };
    }
    const account=(await this.#d.creds(c.channel).catch(()=>null))?.bot ?? null;
    return { inboxAccount:account, id: c.id, name: c.name, channel: c.channel, address: c.address, always: !!c.always, invite, at: c.at, last: lines(this.#d.sql, c.id, 1)[0] ?? null, picture: c.picture ?? null };
  }
}

function outOf(o: OutRow, c: ContactRow | undefined): OutMessage {
  return { id: o.id, contact: o.contact, name: c?.name ?? "", channel: c?.channel ?? "telegram", hatchling: o.hatchling, text: o.text, at: o.at, expiresAt: o.expires_at, status: o.status, note: o.note, doneAt: o.done_at ?? null };
}
