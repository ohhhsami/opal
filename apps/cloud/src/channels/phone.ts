// The owner talking to a hatchling from a chat app. This is everything the Hub does for a channel: connect a bot,
// pair one chat, and pass each message to the local half if it takes it in time, else to the cloud half.
// A channel adds no way to change the egg. Design: plan/23-channels.md.
import { CHANNEL_TAKE_MS, CHANNELS, PHONE_HATCHLING, shortId, type Approval, type ChannelName, type ChannelState, type ChannelTaken, type Nudge } from "@egg/schema";
import { addPending, claim, dropChannel, firstSight, getChannel, jsonOf, newCode, nextDue, overdue, pairChat, putChannel, setAsked, setRef, stateOf, type Asked, type ChannelRow, type Pending } from "../store/channels.ts";
import { getMeta as peopleMeta, setMeta as setPeopleMeta } from "../store/contacts.ts";
import type { Sql } from "../store/sql.ts";
import type { Sealed } from "../vault-crypto.ts";
import { People } from "./people.ts";
import { OK, type Adapter, type Answer, type Button, type Creds, type Hooked, type Incoming, type Ref, type To } from "./adapter.ts";

export type Decision = "once" | "always" | "deny";
/** What a hatchling's object answers when handed a message. */
export type ChatBegun = { ok: true } | { ok: false; reason: "not-provisioned" | "over-budget" };
export type Decided = { ok: true; action: string } | { ok: false; reason: string };

export type PhoneDeps = {
  sql: Sql;
  seal(name: string, value: string): Promise<Sealed>;
  open(name: string, sealed: Sealed): Promise<string | null>;
  adapter(channel: ChannelName): Adapter;
  /** Work that goes on after the platform has its answer. Without it the answer waits for the work. */
  background?(work: Promise<void>): void;
  /** Nudge sockets open now. A local half may be behind one. */
  listeners(): number;
  nudge(message: Nudge): void;
  /** Calls `due` again at this time. */
  wakeAt(ms: number): Promise<void>;
  chat(hatchling: string, channel: ChannelName, text: string): Promise<ChatBegun>;
  decide(hatchling: string, approval: string, decision: Decision): Promise<Decided>;
  /** A phone call is ringing, already known to be from the platform: plan/40-calls.md. */
  ring?(call: { session: string; chat: string | null }): Promise<void>;
  now(): Date;
};

const SAID = {
  paired: "Paired. Say anything.",
  textOnly: "Text only for now.",
  "not-provisioned": "I am not set up in the cloud yet. Open Egg on your Mac once.",
  "over-budget": "Today's budget is spent. Back tomorrow.",
  failed: "That did not reach me. Try again.",
} as const;
const DECISIONS: Record<string, Decision> = { o: "once", a: "always", d: "deny", "1": "once", "2": "always", "3": "deny" };
/** For a platform with no buttons. */
const NUMBERED = "Reply 1 for once, 2 for always, 3 to deny.";
const NUMBERED_SEND = "Reply 1 to send, 2 for always, 3 to deny.";
/** For a phone call, where the answer is said. */
const SPOKEN = "Say once, always or deny.";
const SPOKEN_SEND = "Say send, always or deny.";
const DECIDED: Record<Decision, string> = { once: "allowed once", always: "always allowed", deny: "denied" };
const sealName = (channel: ChannelName): string => `channel:${channel}`;

export class Phone {
  readonly #d: PhoneDeps;
  /** The people a hatchling may message besides the owner. Same channels, same bots: plan/30-reaching-others.md. */
  readonly people: People;

  constructor(deps: PhoneDeps) {
    this.#d = deps;
    this.people = new People({
      sql: deps.sql,
      adapter: deps.adapter,
      creds: async (channel) => {
        const held = await this.#held(channel);
        return held ? { creds: held.creds, bot: held.row.bot, shown: shownOf(held.row) } : null;
      },
      tellOwner: (text, card) => this.#tellOwner(text, card),
      changed: () => deps.nudge({ type: "people" }),
      now: deps.now,
    });
  }

  state(channel: ChannelName): ChannelState {
    const row = getChannel(this.#d.sql, channel);
    const link = row?.code ? (this.#d.adapter(channel).link?.(row.bot, shownOf(row), row.code) ?? null) : null;
    return stateOf(row, channel, this.#d.now(), link);
  }

  /** Checks what the owner typed with the platform, keeps it sealed, and points the platform at this worker where it can. */
  async connect(channel: ChannelName, fields: Creds, origin: string): Promise<ChannelState> {
    const made = await this.#d.adapter(channel).connect(fields, `${origin}/channel/${channel}`);
    putChannel(this.#d.sql, channel, made.bot, made.shown ?? {}, await this.#d.seal(sealName(channel), JSON.stringify(made.creds)), this.#d.now());
    return this.state(channel);
  }

  pair(channel: ChannelName): ChannelState | null {
    if (!getChannel(this.#d.sql, channel)) return null;
    // A code for a phone call is keyed on the phone, so it is digits.
    newCode(this.#d.sql, channel, this.#d.now(), undefined, this.#d.adapter(channel).code === "digits" ? "0123456789" : undefined);
    return this.state(channel);
  }

  async remove(channel: ChannelName): Promise<boolean> {
    const held = await this.#held(channel);
    if (held) await this.#d.adapter(channel).remove?.(held.creds).catch(() => undefined);
    return dropChannel(this.#d.sql, channel);
  }

  /** The platform's call. null means the caller is not the platform: the worker answers 404. */
  async hook(channel: ChannelName, hooked: Hooked): Promise<Answer | null> {
    const adapter = this.#d.adapter(channel);
    const held = await this.#held(channel);
    const got = await adapter.receive(hooked, held?.creds ?? null);
    if (!got) return null;
    const work = (async () => { for (const event of got.events) await this.event(channel, event).catch(() => undefined); })();
    if (this.#d.background) this.#d.background(work);
    else await work;
    return got.answer ?? OK;
  }

  /** One thing that arrived on a channel, already known to be from the platform. */
  async event(channel: ChannelName, e: Incoming): Promise<void> {
    const adapter = this.#d.adapter(channel);
    const held = await this.#held(channel);
    if (!held || !firstSight(this.#d.sql, channel, e.id, this.#d.now())) return;
    // A ringing call is accepted or rejected, never left: even one with no number.
    if (e.kind === "call") return this.#d.ring?.({ session: e.session, chat: e.chat });
    if (!e.chat) return;
    const { row, creds } = held;
    const ref = (e.kind !== "other" && e.ref) || jsonOf<Ref>(row.chat_ref) || {};
    const to: To = { chat: e.chat, ref };
    if (e.chat !== row.chat) {
      // Someone the owner added, or invited and now joining. Their own reference, never the owner's.
      if (await this.people.heard(channel, e, (e.kind !== "other" && e.ref) || {})) return;
      // Any other chat gets an answer to one thing only: the code on the owner's screen.
      if (e.kind === "text" && this.#isCode(row, e.text)) {
        pairChat(this.#d.sql, channel, e.chat, ref);
        await adapter.send(creds, to, SAID.paired);
      }
      return;
    }
    if (JSON.stringify(ref) !== row.chat_ref) setRef(this.#d.sql, channel, ref);
    setPeopleMeta(this.#d.sql, "last", channel);
    if (e.kind === "button") return this.#decided(channel, adapter, creds, to, e.data, e.press ?? null);
    if (e.kind === "other") return adapter.send(creds, to, SAID.textOnly);
    if (/^\/start\b/.test(e.text)) return;
    const asked = jsonOf<Asked>(row.asked);
    if (asked && /^[123]$/.test(e.text.trim())) {
      const data = "message" in asked ? `ms|${asked.message}|${e.text.trim()}` : `ap|${asked.hatchling}|${asked.approval}|${e.text.trim()}`;
      return this.#decided(channel, adapter, creds, to, data, null);
    }
    await this.#heard(channel, adapter, creds, to, e.text);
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
    const held = await this.#held(channel);
    if (!held?.row.chat || !text.trim()) return false;
    await this.#d.adapter(channel).send(held.creds, { chat: held.row.chat, ref: jsonOf<Ref>(held.row.chat_ref) ?? {} }, text, buttons);
    return true;
  }

  /** An approval card. Its three answers are buttons where the platform has them and they fit, else numbers. */
  async approval(channel: ChannelName, hatchling: string, name: string, card: Approval): Promise<void> {
    const adapter = this.#d.adapter(channel);
    const data = (letter: string): string => `ap|${hatchling}|${card.id}|${letter}`;
    const fits = adapter.buttons && new TextEncoder().encode(data("o")).length <= adapter.buttonBytes;
    const buttons = fits ? [{ text: "Once", data: data("o") }, { text: "Always", data: data("a") }, { text: "Deny", data: data("d") }] : [];
    const how = fits ? "" : adapter.buttons ? "\nAnswer in Egg." : `\n${adapter.spoken ? SPOKEN : NUMBERED}`;
    const sent = await this.say(channel, `${name} asks: ${card.action}${card.detail ? `\n${card.detail}` : ""}${how}`, buttons).catch(() => false);
    if (sent && !adapter.buttons) setAsked(this.#d.sql, channel, { hatchling, approval: card.id });
  }

  #isCode(row: ChannelRow, text: string): boolean {
    if (!row.code || !row.code_expires || Date.parse(row.code_expires) <= this.#d.now().getTime()) return false;
    // Typed as it is, or carried by the link Egg shows. Its first word is the code, whatever a mail or a phone adds after.
    return text.replace(/^\/start\s+/, "").trim().split(/\s+/)[0]!.toUpperCase() === row.code;
  }

  async #heard(channel: ChannelName, adapter: Adapter, creds: Creds, to: To, text: string): Promise<void> {
    const now = this.#d.now();
    const local = this.#d.listeners() > 0;
    const pending: Pending = { id: `msg_${shortId()}`, channel, text, at: now.toISOString(), due: now.getTime() + (local ? CHANNEL_TAKE_MS : 0), state: "waiting" };
    addPending(this.#d.sql, pending);
    await adapter.typing?.(creds, to).catch(() => undefined);
    if (!local) return this.#toCloud(pending);
    this.#d.nudge({ type: "chat", channel, id: pending.id });
    await this.#d.wakeAt(pending.due);
  }

  async #toCloud(p: Pending): Promise<void> {
    if (!claim(this.#d.sql, p.id, "cloud")) return;
    const begun = await this.#d.chat(PHONE_HATCHLING, p.channel, p.text).catch((): { ok: false; reason: "failed" } => ({ ok: false, reason: "failed" }));
    if (!begun.ok) await this.say(p.channel, SAID[begun.reason]).catch(() => false);
  }

  /** What the owner typed for a channel, opened: for the calls, which dial out with it. */
  async creds(channel: ChannelName): Promise<Creds | null> {
    return (await this.#held(channel))?.creds ?? null;
  }

  /** A line to the owner on the channel they last used. False when no chat is paired. */
  tell(text: string): Promise<boolean> { return this.#tellOwner(text); }

  /** The owner's own chat: the channel they last wrote from, else any paired one. */
  ownerChannel(): ChannelName | null {
    const paired = CHANNELS.filter((c) => !!getChannel(this.#d.sql, c)?.chat);
    const last = peopleMeta(this.#d.sql, "last") as ChannelName | null;
    return last && paired.includes(last) ? last : (paired[0] ?? null);
  }

  async #tellOwner(text: string, card?: string): Promise<boolean> {
    const channel = this.ownerChannel();
    if (!channel) return false;
    if (!card) return this.say(channel, text);
    const adapter = this.#d.adapter(channel);
    const data = (letter: string): string => `ms|${card}|${letter}`;
    const fits = adapter.buttons && new TextEncoder().encode(data("s")).length <= adapter.buttonBytes;
    const buttons = fits ? [{ text: "Send", data: data("s") }, { text: "Always", data: data("a") }, { text: "Deny", data: data("d") }] : [];
    const how = fits ? "" : adapter.buttons ? "\nAnswer in Egg." : `\n${adapter.spoken ? SPOKEN_SEND : NUMBERED_SEND}`;
    const sent = await this.say(channel, `${text}${how}`, buttons);
    if (sent && !adapter.buttons) setAsked(this.#d.sql, channel, { message: card });
    return sent;
  }

  async #decided(channel: ChannelName, adapter: Adapter, creds: Creds, to: To, data: string, press: Ref | null): Promise<void> {
    if (data.startsWith("ms|")) {
      const said = await this.people.decideFromChat(data).catch(() => "That did not work. Answer in Egg.");
      setAsked(this.#d.sql, channel, null);
      if (press && adapter.settle) await adapter.settle(creds, to, press, said);
      else await adapter.send(creds, to, said);
      return;
    }
    const [kind, hatchling, approval, letter] = data.split("|");
    const decision = DECISIONS[letter ?? ""];
    if (kind !== "ap" || !hatchling || !approval || !decision) return;
    const result = await this.#d.decide(hatchling, approval, decision).catch((): Decided => ({ ok: false, reason: "failed" }));
    const text = result.ok ? `${result.action}: ${DECIDED[decision]}` : result.reason === "expired" ? "This one has expired." : result.reason === "answered" ? "Already answered." : "That did not work. Answer in Egg.";
    setAsked(this.#d.sql, channel, null);
    if (press && adapter.settle) await adapter.settle(creds, to, press, text);
    else await adapter.send(creds, to, text);
  }

  /** The row and what was sealed with it. A row from before there were several channels holds the bare token. */
  async #held(channel: ChannelName): Promise<{ row: ChannelRow; creds: Creds } | null> {
    const row = getChannel(this.#d.sql, channel);
    const opened = row ? await this.#d.open(sealName(channel), { iv: row.iv, ct: row.ct }) : null;
    if (!row || !opened) return null;
    return { row, creds: jsonOf<Creds>(opened.startsWith("{") ? opened : null) ?? { token: opened, secret: row.secret } };
  }
}

const shownOf = (row: ChannelRow): Ref => jsonOf<Ref>(row.shown) ?? (row.channel === "telegram" ? { username: row.bot.replace(/^@/, "") } : {});
