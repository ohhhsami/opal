// The owner talking to a hatchling from a chat app. This is everything the Hub does for a channel: connect a bot,
// pair one chat, and pass each message to the local half if it takes it in time, else to the cloud half.
// A channel adds no way to change the egg. Design: plan/23-channels.md.
import { CHANNEL_TAKE_MS, PHONE_HATCHLING, shortId, type Approval, type ChannelName, type ChannelState, type ChannelTaken, type Nudge } from "@egg/schema";
import { sameSecret } from "../auth.ts";
import { addPending, claim, dropChannel, firstSight, getChannel, newCode, nextDue, overdue, pairChat, putChannel, stateOf, type ChannelRow, type Pending } from "../store/channels.ts";
import type { Sql } from "../store/sql.ts";
import type { Sealed } from "../vault-crypto.ts";
import { parseUpdate, type Button, type Telegram } from "./telegram.ts";

export type Decision = "once" | "always" | "deny";
/** What a hatchling's object answers when handed a message. */
export type ChatBegun = { ok: true } | { ok: false; reason: "not-provisioned" | "over-budget" };
export type Decided = { ok: true; action: string } | { ok: false; reason: string };

export type PhoneDeps = {
  sql: Sql;
  seal(name: string, value: string): Promise<Sealed>;
  open(name: string, sealed: Sealed): Promise<string | null>;
  bot(token: string): Telegram;
  /** Nudge sockets open now. A local half may be behind one. */
  listeners(): number;
  nudge(message: Nudge): void;
  /** Calls `due` again at this time. */
  wakeAt(ms: number): Promise<void>;
  chat(hatchling: string, channel: ChannelName, text: string): Promise<ChatBegun>;
  decide(hatchling: string, approval: string, decision: Decision): Promise<Decided>;
  now(): Date;
};

const SAID = {
  paired: "Paired. Say anything.",
  textOnly: "Text only for now.",
  "not-provisioned": "I am not set up in the cloud yet. Open Egg on your Mac once.",
  "over-budget": "Today's budget is spent. Back tomorrow.",
  failed: "That did not reach me. Try again.",
} as const;
const DECISIONS: Record<string, Decision> = { o: "once", a: "always", d: "deny" };
const DECIDED: Record<Decision, string> = { once: "allowed once", always: "always allowed", deny: "denied" };
const sealName = (channel: ChannelName): string => `channel:${channel}`;

export class Phone {
  readonly #d: PhoneDeps;

  constructor(deps: PhoneDeps) {
    this.#d = deps;
  }

  state(channel: ChannelName): ChannelState {
    return stateOf(getChannel(this.#d.sql, channel), channel, this.#d.now());
  }

  /** Checks the token with Telegram, keeps it sealed, and points the bot's webhook at this worker. */
  async connect(channel: ChannelName, token: string, origin: string): Promise<ChannelState> {
    const bot = this.#d.bot(token);
    const me = await bot.me();
    const secret = Array.from(crypto.getRandomValues(new Uint8Array(24)), (b) => b.toString(16).padStart(2, "0")).join("");
    await bot.setWebhook(`${origin}/channel/${channel}`, secret);
    putChannel(this.#d.sql, channel, me.username, secret, await this.#d.seal(sealName(channel), token), this.#d.now());
    return this.state(channel);
  }

  pair(channel: ChannelName): ChannelState | null {
    if (!getChannel(this.#d.sql, channel)) return null;
    newCode(this.#d.sql, channel, this.#d.now());
    return this.state(channel);
  }

  async remove(channel: ChannelName): Promise<boolean> {
    const bot = await this.#bot(channel);
    await bot?.bot.deleteWebhook().catch(() => undefined);
    return dropChannel(this.#d.sql, channel);
  }

  /** The platform's webhook. False means the caller is not the platform: the worker answers 404. */
  async hook(channel: ChannelName, secret: string | null, raw: unknown): Promise<boolean> {
    const row = getChannel(this.#d.sql, channel);
    if (!row || !secret || !(await sameSecret(secret, row.secret))) return false;
    const update = parseUpdate(raw);
    if (!update || !firstSight(this.#d.sql, channel, update.update)) return true;
    const bot = await this.#bot(channel);
    if (!bot || !update.chat) return true;
    if (update.chat !== row.chat) {
      // An unpaired chat gets an answer to one thing only: the code on the owner's screen.
      if (update.kind === "text" && this.#isCode(row, update.text)) {
        pairChat(this.#d.sql, channel, update.chat);
        await bot.bot.send(update.chat, SAID.paired);
      }
      return true;
    }
    if (update.kind === "button") await this.#pressed(bot.bot, update.chat, update.data, update.query, update.message);
    else if (update.kind === "other") await bot.bot.send(update.chat, SAID.textOnly);
    else if (!/^\/start\b/.test(update.text)) await this.#heard(channel, bot.bot, update.chat, update.text);
    return true;
  }

  /** The local half takes a message it was nudged about. Only one side ever gets it. */
  take(id: string): ChannelTaken {
    const taken = claim(this.#d.sql, id, "local");
    return taken ? { ok: true, text: taken.text } : { ok: false };
  }

  /** Messages the local half did not take in time go to the cloud half. */
  async due(): Promise<void> {
    for (const p of overdue(this.#d.sql, this.#d.now().getTime())) await this.#toCloud(p);
    const next = nextDue(this.#d.sql);
    if (next !== null) await this.#d.wakeAt(next);
  }

  /** Something a hatchling says to the owner. False when no chat is paired. */
  async say(channel: ChannelName, text: string, buttons: Button[] = []): Promise<boolean> {
    const bot = await this.#bot(channel);
    if (!bot?.row.chat || !text.trim()) return false;
    await bot.bot.send(bot.row.chat, text, buttons);
    return true;
  }

  /** An approval card, with its three answers as buttons when they fit Telegram's 64 bytes. */
  async approval(channel: ChannelName, hatchling: string, name: string, card: Approval): Promise<void> {
    const data = (letter: string): string => `ap|${hatchling}|${card.id}|${letter}`;
    const fits = new TextEncoder().encode(data("o")).length <= 64;
    const buttons = fits ? [{ text: "Once", data: data("o") }, { text: "Always", data: data("a") }, { text: "Deny", data: data("d") }] : [];
    await this.say(channel, `${name} asks: ${card.action}${card.detail ? `\n${card.detail}` : ""}${fits ? "" : "\nAnswer in Egg."}`, buttons).catch(() => false);
  }

  #isCode(row: ChannelRow, text: string): boolean {
    if (!row.code || !row.code_expires || Date.parse(row.code_expires) <= this.#d.now().getTime()) return false;
    // Typed as it is, or carried by the link Egg shows: t.me/<bot>?start=<code> arrives as "/start <code>".
    return text.replace(/^\/start\s+/, "").trim().toUpperCase() === row.code;
  }

  async #heard(channel: ChannelName, bot: Telegram, chat: string, text: string): Promise<void> {
    const now = this.#d.now();
    const local = this.#d.listeners() > 0;
    const pending: Pending = { id: `msg_${shortId()}`, channel, text, at: now.toISOString(), due: now.getTime() + (local ? CHANNEL_TAKE_MS : 0), state: "waiting" };
    addPending(this.#d.sql, pending);
    await bot.typing(chat);
    if (!local) return this.#toCloud(pending);
    this.#d.nudge({ type: "chat", channel, id: pending.id });
    await this.#d.wakeAt(pending.due);
  }

  async #toCloud(p: Pending): Promise<void> {
    if (!claim(this.#d.sql, p.id, "cloud")) return;
    const begun = await this.#d.chat(PHONE_HATCHLING, p.channel, p.text).catch((): { ok: false; reason: "failed" } => ({ ok: false, reason: "failed" }));
    if (!begun.ok) await this.say(p.channel, SAID[begun.reason]).catch(() => false);
  }

  async #pressed(bot: Telegram, chat: string, data: string, query: string, message: number | null): Promise<void> {
    const [kind, hatchling, approval, letter] = data.split("|");
    const decision = DECISIONS[letter ?? ""];
    if (kind !== "ap" || !hatchling || !approval || !decision) return bot.answer(query);
    const result = await this.#d.decide(hatchling, approval, decision).catch((): Decided => ({ ok: false, reason: "failed" }));
    const text = result.ok ? `${result.action}: ${DECIDED[decision]}` : result.reason === "expired" ? "This one has expired." : result.reason === "answered" ? "Already answered." : "That did not work. Answer in Egg.";
    await bot.answer(query);
    if (message !== null) await bot.edit(chat, message, text);
    else await bot.send(chat, text);
  }

  async #bot(channel: ChannelName): Promise<{ bot: Telegram; row: ChannelRow } | null> {
    const row = getChannel(this.#d.sql, channel);
    const token = row ? await this.#d.open(sealName(channel), { iv: row.iv, ct: row.ct }) : null;
    return row && token ? { bot: this.#d.bot(token), row } : null;
  }
}
