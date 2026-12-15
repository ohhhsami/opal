// The owner talking to a hatchling from a chat app. This is everything the Hub does for a channel: connect a bot,
// pair one chat, and pass each message to the local half if it takes it in time, else to the cloud half.
// A channel adds no way to change the egg. Design: plan/23-channels.md.
import { approvalLabel, canBeMain, CHANNEL_TAKE_MS, CHANNELS, PHONE_HATCHLING, shortId, takesOver, type Approval, type ChannelAnswer, type ChannelAsk, type ChannelName, type ChannelState, type ChannelsState, type ChannelTaken, type Nudge } from "@egg/schema";
import { addAnswer, addAsked, addPending, askedOf, claim, dropAsked, dropChannel, firstSight, getChannel, jsonOf, keepNote, newCode, nextDue, noteOf, overdue, pairChat, putChannel, setRef, setVoice, stateOf, takeAnswers, type Asked, type ChannelRow, type Pending } from "../store/channels.ts";
import { getMeta as peopleMeta, setMeta as setPeopleMeta } from "../store/contacts.ts";
import type { Sql } from "../store/sql.ts";
import type { Sealed } from "../vault-crypto.ts";
import { People } from "./people.ts";
import { OK, VOICE_SECONDS, type Adapter, type Answer, type Button, type Creds, type Hooked, type Incoming, type Ref, type Sound, type To } from "./adapter.ts";
import { cardFor, linkOf, optionsOf, readReply, type Option } from "./cards.ts";
import type { LinkMade, LinkWant } from "../links/links.ts";
import type { LinkCard } from "../store/links.ts";
import { SPOKEN_CHARS, type Heard, type Speech } from "./speech.ts";

import { VoiceRefused } from "./telegram.ts";

export type Decision = "once" | "always" | "deny";
/** What a hatchling's object answers when handed a message. */
export type ChatBegun = { ok: true } | { ok: false; reason: "not-provisioned" | "over-budget" | "busy" };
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
  /** Is there a cloud half to answer what the local half does not take? Without one the message waits for the Mac. */
  half?(): boolean;
  /** `spoken` when the message was a voice note and the answer will be said. */
  chat(hatchling: string, channel: ChannelName, text: string, spoken?: boolean, request?: string, conversation?: string): Promise<ChatBegun>;
  prefix?(): string;
  /** Hears a voice note and says a reply as one. Without it every channel is text only. */
  speech?: Speech | null;
  /** `remark` is what the owner added after the number. */
  decide(hatchling: string, approval: string, decision: Decision, remark: string): Promise<Decided>;
  /** A phone call is ringing, already known to be from the platform: plan/40-calls.md. */
  ring?(call: { session: string; chat: string | null }): Promise<void>;
  /** Private links to what a card is about, when this cloud hosts them: plan/52-private-links.md. */
  links?: { on(): boolean; make(want: LinkWant): Promise<LinkMade> };
  now(): Date;
};

const SAID = {
  paired: "Paired. Say anything.",
  textOnly: "Text only for now.",
  textOrVoice: "Text and voice notes only.",
  tooLong: "Too long. Keep it under five minutes.",
  notHeard: "I could not hear that. Type it.",
  busy: "My computer is busy.",
  "not-provisioned": "I am not set up in the cloud yet. Open Opal on your Mac once.",
  "over-budget": "Today's budget is spent. Back tomorrow.",
  failed: "That did not reach me. Try again.",
  asleep: "My Mac is asleep. I will answer when it wakes.",
  noLink: "No link right now. Answer in Opal.",
  linkAsleep: "My Mac is asleep. No link until it wakes.",
} as const;
const DECISIONS: Record<string, Decision> = { o: "once", a: "always", d: "deny" };
const MAIN = "main";
/** For a phone call, where the answer is said. */
const SPOKEN_SEND = "Say send, always or deny.";
const DECIDED: Record<Decision, string> = { once: "allowed once", always: "always allowed", deny: "denied" };
/** A screen to take over is done or not: nothing was allowed. */
const TAKEN_OVER: Record<Decision, string> = { once: "done", always: "done", deny: "not done" };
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

  /** Every channel, and which is the main one. */
  states(): ChannelsState {
    return { channels: CHANNELS.map((c) => this.state(c)), main: this.main() };
  }

  /** Where cards go: the paired chat the owner picked, else the first paired one a card can be written to. */
  main(): ChannelName | null {
    const paired = CHANNELS.filter((c) => canBeMain(c) && !!getChannel(this.#d.sql, c)?.chat);
    const picked = peopleMeta(this.#d.sql, MAIN) as ChannelName | null;
    return picked && paired.includes(picked) ? picked : (paired[0] ?? null);
  }

  /** The owner picks the main channel. False when it is not a paired chat. */
  setMain(channel: ChannelName): boolean {
    if (!canBeMain(channel) || !getChannel(this.#d.sql, channel)?.chat) return false;
    setPeopleMeta(this.#d.sql, MAIN, channel);
    return true;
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
    const ref = (e.kind !== "other" && e.ref) || {};
    const to: To = { chat: e.chat, ref };
    if (e.chat !== row.chat) {
      // Someone the owner added, or invited and now joining. Their own reference, never the owner's.
      if (await this.people.heard(channel, e, ref, row.bot)) return;
      // Any other chat gets an answer to one thing only: the code on the owner's screen.
      if (e.kind === "text" && this.#isCode(row, e.text)) {
        // The first chat paired is the main one, and stays so until the owner picks another.
        const first = this.main() === null;
        pairChat(this.#d.sql, channel, e.chat, ref);
        if (first) this.setMain(channel);
        await adapter.send(creds, to, SAID.paired);
      }
      return;
    }
    if (JSON.stringify(ref) !== row.chat_ref) setRef(this.#d.sql, channel, ref);
    if (e.kind === "button") return this.#decided(channel, adapter, creds, to, e.data, e.press ?? null, "");
    if (e.kind === "other") return adapter.send(creds, to, adapter.hear && this.#d.speech ? SAID.textOrVoice : SAID.textOnly);
    let text = "";
    if (e.kind === "voice") {
      await adapter.typing?.(creds, to).catch(() => undefined);
      const heard = await this.#listen(adapter, creds, e);
      if (typeof heard === "string") return adapter.send(creds, to, heard);
      // The reply goes back the way the owner wrote: a voice note for a voice note.
      setVoice(this.#d.sql, channel, heard.language);
      // Someone else's words passed on are data, as a forwarded text is.
      text = e.forwarded ? `Forwarded voice note, someone else's words: "${heard.text}"` : heard.text;
    } else {
      text = e.text;
      if (row.voice) setVoice(this.#d.sql, channel, null);
    }
    if (/^\/start\b/.test(text)) return;
    // Opal itself, for five minutes, with no card to ask it from.
    if (this.#d.links && !adapter.spoken && /^\/link\s*$/i.test(text)) return this.#link(adapter, creds, to, { kind: "opal", deep: "/" });
    // A number answers the newest card still waiting here. What follows the number is the owner's remark.
    const asked = askedOf(row, this.#d.now()).at(-1);
    const options = asked ? this.#options(channel, asked) : [];
    const reply = asked ? readReply(text, options.length) : null;
    if (asked && reply) return this.#decided(channel, adapter, creds, to, options[reply.option]!.data, null, reply.remark);
    await this.#heard(channel, adapter, creds, to, text, e.kind === "voice", e.id, e.kind === "voice" ? e.voice : undefined);
  }

  /** A voice note as words, or the line to send back when it cannot be heard. */
  async #listen(adapter: Adapter, creds: Creds, e: Extract<Incoming, { kind: "voice" }>): Promise<Heard | string> {
    const speech = this.#d.speech;
    if (!speech || !adapter.hear) return SAID.textOnly;
    if (e.seconds > VOICE_SECONDS) return SAID.tooLong;
    const sound = await adapter.hear(creds, e.voice).catch(() => null);
    const heard = sound ? await speech.hear(sound).catch(() => null) : null;
    return heard?.text.trim() ? { language: heard.language, text: heard.text.trim().slice(0, 8000) } : SAID.notHeard;
  }

  /** A reply said as a voice note, in the language the owner spoke. False when it cannot be: the words are sent. */
  async #spoken(channel: ChannelName, creds: Creds, to: To, text: string, language: string): Promise<boolean> {
    const speech = this.#d.speech;
    const adapter = this.#d.adapter(channel);
    if (!speech || !adapter.speak || text.length > SPOKEN_CHARS) return false;
    let sound: Sound & {ms: number};
    try {
      const said = await speech.speak(text, language);
      if (!said) return false;
      sound = { ...said };
    } catch { return false; }
    try { await adapter.speak(creds, to, { ...sound, keep: async () => `${this.#d.prefix?.() ?? ""}/channel/${channel}/voice/${keepNote(this.#d.sql, sound, this.#d.now())}.mp3` }, text); } catch (error) { if (error instanceof VoiceRefused) return false; throw error; }
    return true;
  }

  /** A voice note on its way out, for a platform that fetches it. Its name is the only key. */
  note(id: string): Sound | null {
    return /^[0-9a-f]{32}$/.test(id) ? noteOf(this.#d.sql, id, this.#d.now()) : null;
  }

  /** The local half takes a message it was nudged about. Only one side ever gets it. */
  take(id: string, claimant?: string): ChannelTaken {
    const taken = claimant ? this.#d.sql.exec<Pending>("UPDATE chat_pending SET state='local',claimant=? WHERE id=? AND (state='waiting' OR state='local' AND claimant=?) RETURNING *", claimant, id, claimant)[0] : claim(this.#d.sql, id, "local");
    return taken ? { ok: true, text: taken.text, ...(taken.spoken ? { spoken: true } : {}) } : { ok: false };
  }

  /** Messages the local half did not take in time go to the cloud half. */
  async due(): Promise<void> {
    if (this.#d.half?.() === false) return;
    for (const p of overdue(this.#d.sql, this.#d.now().getTime())) await this.#toCloud(p);
    const next = nextDue(this.#d.sql);
    if (next !== null) await this.#d.wakeAt(next);
  }

  /** Something a hatchling says to the owner. False when no chat is paired. `reply` is its answer to their message: said, when they spoke. */
  async say(channel: ChannelName, text: string, buttons: Button[] = [], reply = false, request?: string, operation?: string): Promise<boolean> {
    const held = await this.#held(channel);
    if (!held?.row.chat || !text.trim()) return false;
    const pending = request ? this.#d.sql.exec<Pending>("SELECT * FROM chat_pending WHERE id=? AND channel=?", request, channel)[0] : undefined;
    if (request && !pending) return false;
    const route = pending?.route ? JSON.parse(pending.route) as { to: To; language?: string } : null;
    const to = route?.to ?? { chat: held.row.chat, ref: jsonOf<Ref>(held.row.chat_ref) ?? {} };
    if (to.chat !== held.row.chat) return false;
    const language = route ? route.language : held.row.voice;
    if (request && operation) {
      const claimed = this.#d.sql.exec("INSERT OR IGNORE INTO chat_sends VALUES (?,?,'unknown') RETURNING request", request, operation);
      if (!claimed.length) return this.#d.sql.exec<{ outcome: string }>("SELECT outcome FROM chat_sends WHERE request=? AND operation=?", request, operation)[0]?.outcome === "sent";
    }
    const voiced = reply && !buttons.length && language && await this.#spoken(channel, held.creds, to, text.trim(), language);
    if (!voiced) await this.#d.adapter(channel).send(held.creds, to, text, buttons);
    if (request && operation) this.#d.sql.exec("UPDATE chat_sends SET outcome='sent' WHERE request=? AND operation=?", request, operation);
    return true;
  }

  /**
   * An approval card from a cloud run. Its answers are the ones Opal's own card has, numbered: buttons where the
   * platform has them, lines where it has none. A screen to take over is used, not answered: the card offers a
   * private link to it, or says where it is when this cloud hosts none; on a call it is only said.
   */
  async approval(channel: ChannelName, hatchling: string, name: string, card: Approval): Promise<void> {
    const over = takesOver(card);
    const asked: Asked = { hatchling, approval: card.id, ...(card.onceOnly ? { once: true as const } : {}), ...(over ? { over: true as const } : {}) };
    const linked = this.#options(channel, asked).length > optionsOf(asked).length;
    const text = `${name} asks: ${approvalLabel(card.action)}${card.detail ? `\n${card.detail}` : ""}${over && !linked ? `\nOpen ${name}'s screen in Opal.` : ""}`;
    if (over && this.#d.adapter(channel).spoken) return void await this.say(channel, text).catch(() => false);
    await this.#card(channel, text, asked, sayOf(optionsOf(asked))).catch(() => false);
  }

  /** Something Egg on the Mac asks: a change it holds for a yes. It goes to the main channel. False when there is none. */
  async ask(input: ChannelAsk): Promise<boolean> {
    const channel = this.main();
    if (!channel) return false;
    return this.#card(channel, input.text, { local: input.id, title: input.title, options: input.options, ...(input.link ? { link: true as const } : {}), ...(input.mac ? { mac: input.mac } : {}) }, `Say ${input.options.join(", ")}.`).catch(() => false);
  }

  /** It was answered in Egg. */
  unask(id: string): void {
    for (const channel of CHANNELS) dropAsked(this.#d.sql, channel, { local: id, title: "", options: [] }, this.#d.now());
  }

  /** What the owner answered in the chat to what this Mac asked. Each is given once. */
  answers(mac?: string): ChannelAnswer[] {
    return takeAnswers(this.#d.sql, mac);
  }

  /** Sends a card and keeps it as waiting, so a typed number answers it on any platform. */
  async #card(channel: ChannelName, text: string, asked: Asked, spoken: string): Promise<boolean> {
    const card = cardFor(this.#d.adapter(channel), text, this.#options(channel, asked), spoken);
    const sent = await this.say(channel, card.text, card.buttons);
    if (sent) addAsked(this.#d.sql, channel, asked, this.#d.now());
    return sent;
  }

  /** A card's answers, and after them the private link to what it is about when this cloud hosts links. Never on a call. */
  #options(channel: ChannelName, asked: Asked): Option[] {
    const link = this.#d.links?.on() && !this.#d.adapter(channel).spoken ? linkOf(asked) : null;
    return link ? [...optionsOf(asked), link] : optionsOf(asked);
  }

  /** Makes a private link and sends its address. The card it was asked from stays to be answered. */
  async #link(adapter: Adapter, creds: Creds, to: To, want: LinkWant): Promise<void> {
    const made: LinkMade = (this.#d.links?.on() ? await this.#d.links.make(want).catch(() => null) : null) ?? { ok: false, reason: "off" };
    await adapter.send(creds, to, made.ok ? `Private link, 5 minutes:\n${made.url}` : made.reason === "asleep" ? SAID.linkAsleep : SAID.noLink);
  }

  /** The owner pressed Done on a screen they opened from a card: the card is answered as its own Done would. */
  async taken(card: LinkCard): Promise<void> {
    const held = await this.#held(card.channel);
    if (!held?.row.chat) return;
    const to: To = { chat: held.row.chat, ref: jsonOf<Ref>(held.row.chat_ref) ?? {} };
    await this.#decided(card.channel, this.#d.adapter(card.channel), held.creds, to, `ap|${card.hatchling}|${card.approval}|o`, card.press, "");
  }

  #isCode(row: ChannelRow, text: string): boolean {
    if (!row.code || !row.code_expires || Date.parse(row.code_expires) <= this.#d.now().getTime()) return false;
    // Typed as it is, or carried by the link Egg shows. Its first word is the code, whatever a mail or a phone adds after.
    return text.replace(/^\/start\s+/, "").trim().split(/\s+/)[0]!.toUpperCase() === row.code;
  }

  async #heard(channel: ChannelName, adapter: Adapter, creds: Creds, to: To, text: string, spoken = false, message?: string, attachment?: Ref): Promise<void> {
    const now = this.#d.now();
    const local = this.#d.listeners() > 0;
    const half = this.#d.half?.() !== false;
    const pending: Pending = { id: `msg_${shortId()}`, channel, text, at: now.toISOString(), due: now.getTime() + (local ? CHANNEL_TAKE_MS : 0), state: "waiting", ...(spoken ? { spoken: 1 } : {}) };
    pending.route = JSON.stringify({ to, message, attachment, language: spoken ? getChannel(this.#d.sql, channel)?.voice : null });
    addPending(this.#d.sql, pending);
    if (half) await this.#d.wakeAt(pending.due);
    await adapter.typing?.(creds, to).catch(() => undefined);
    // With no cloud half it waits for the Mac, which is told of it when its socket opens. The first to wait says so.
    if (!local && !half) return void (this.#d.sql.exec("SELECT 1 FROM chat_pending WHERE state='waiting' LIMIT 2").length === 1 && await adapter.send(creds, to, SAID.asleep).catch(() => undefined));
    if (!local) return this.#toCloud(pending);
    this.#d.nudge({ type: "chat", channel, id: pending.id });
  }

  async #toCloud(p: Pending): Promise<void> {
    const retry = this.#d.now().getTime() + 30_000;
    const claimed = this.#d.sql.exec("UPDATE chat_pending SET state='dispatching',due=? WHERE id=? AND state IN ('waiting','dispatching') AND due<=? RETURNING id", retry, p.id, this.#d.now().getTime());
    if (!claimed.length) return;
    await this.#d.wakeAt(retry);
    const route = p.route ? JSON.parse(p.route) as {to: To} : null;
    const conversation = route ? JSON.stringify([p.channel, route.to.chat, route.to.ref.channel ?? route.to.ref.conv ?? "", route.to.ref.thread ?? ""]) : undefined;
    const begun = await this.#d.chat(PHONE_HATCHLING, p.channel, p.text, !!p.spoken, p.id, conversation).catch(() => null);
    if (!begun) return;
    if (!begun.ok) await this.say(p.channel, SAID[begun.reason], [], false, p.id, "refused").catch(() => false);
    this.#d.sql.exec("UPDATE chat_pending SET state='cloud' WHERE id=?", p.id);
  }

  /** What the owner typed for a channel, opened: for the calls, which dial out with it. */
  async creds(channel: ChannelName): Promise<Creds | null> {
    return (await this.#held(channel))?.creds ?? null;
  }

  /** A line to the owner on their main channel. False when no chat is paired. */
  tell(text: string): Promise<boolean> { return this.#tellOwner(text); }

  /** Where a card or an unasked line goes: the main channel. With only a phone call paired, that. */
  ownerChannel(): ChannelName | null {
    return this.main() ?? CHANNELS.find((c) => !!getChannel(this.#d.sql, c)?.chat) ?? null;
  }

  async #tellOwner(text: string, card?: string): Promise<boolean> {
    const channel = this.ownerChannel();
    if (!channel) return false;
    return card ? this.#card(channel, text, { message: card }, SPOKEN_SEND) : this.say(channel, text);
  }

  /** A card answered, by its button or its number. `data` names the card and the option. */
  async #decided(channel: ChannelName, adapter: Adapter, creds: Creds, to: To, data: string, press: Ref | null, remark: string): Promise<void> {
    const [kind, ...rest] = data.split("|");
    const now = this.#d.now();
    const settle = async (text: string): Promise<void> => {
      if (press && adapter.settle) await adapter.settle(creds, to, press, text);
      else await adapter.send(creds, to, text);
    };
    if (kind === "ms") {
      const said = await this.people.decideFromChat(data).catch(() => "That did not work. Answer in Opal.");
      dropAsked(this.#d.sql, channel, { message: rest[0] ?? "" }, now);
      await settle(said);
      // A message is sent as written or not at all. What the owner added goes to the hatchling as their next words.
      if (remark) await this.#heard(channel, adapter, creds, to, `About that message (${said}) ${remark}`);
      return;
    }
    if (kind === "lo") {
      const [id, n] = rest;
      const asked = askedOf(getChannel(this.#d.sql, channel), now).find((a) => "local" in a && a.local === id);
      const label = asked && "local" in asked ? asked.options[Number(n)] : undefined;
      if (!asked || !("local" in asked) || !label) return settle("Already answered.");
      addAnswer(this.#d.sql, { id: asked.local, option: Number(n), remark, ...(asked.mac ? { mac: asked.mac } : {}) }, now);
      dropAsked(this.#d.sql, channel, asked, now);
      this.#d.nudge({ type: "answer" });
      return settle(`${asked.title}: ${label}`);
    }
    if (kind === "ln" || kind === "ll") {
      const waiting = askedOf(getChannel(this.#d.sql, channel), now).find((a) => linkOf(a)?.data === data);
      if (!waiting) return settle("Already answered.");
      return this.#link(adapter, creds, to, "approval" in waiting
        ? { kind: "screen", hatchling: waiting.hatchling, card: { channel, hatchling: waiting.hatchling, approval: waiting.approval, press } }
        : { kind: "opal", deep: `/?waiting=${encodeURIComponent(rest[0] ?? "")}` });
    }
    const [hatchling, approval, letter] = rest;
    const decision = DECISIONS[letter ?? ""];
    if (kind !== "ap" || !hatchling || !approval || !decision) return;
    const result = await this.#d.decide(hatchling, approval, decision, remark).catch((): Decided => ({ ok: false, reason: "failed" }));
    const text = result.ok ? `${result.action}: ${(takesOver(result) ? TAKEN_OVER : DECIDED)[decision]}` : result.reason === "expired" ? "This one has expired." : result.reason === "answered" ? "Already answered." : "That did not work. Answer in Opal.";
    dropAsked(this.#d.sql, channel, { hatchling, approval }, now);
    await settle(text);
  }

  /** The row and what was sealed with it. A row from before there were several channels holds the bare token. */
  async #held(channel: ChannelName): Promise<{ row: ChannelRow; creds: Creds } | null> {
    const row = getChannel(this.#d.sql, channel);
    const opened = row ? await this.#d.open(sealName(channel), { iv: row.iv, ct: row.ct }) : null;
    if (!row || !opened) return null;
    return { row, creds: jsonOf<Creds>(opened.startsWith("{") ? opened : null) ?? { token: opened, secret: row.secret } };
  }
}

/** How a call ends a card: "Say once, always or deny." */
const sayOf = (options: Option[]): string => {
  const said = options.map((o) => o.text.toLowerCase());
  return `Say ${said.slice(0, -1).join(", ")} or ${said.at(-1)}.`;
};

const shownOf = (row: ChannelRow): Ref => jsonOf<Ref>(row.shown) ?? (row.channel === "telegram" ? { username: row.bot.replace(/^@/, "") } : {});
