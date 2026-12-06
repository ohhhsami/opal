// The phone calls themselves. Who is let in, accepting and rejecting, the sideband socket to each live call with
// its tool loop, what is said on it, calls out, and the limits. No audio comes here: only events and tools.
// What the owner asks on a call goes to the hatchling as a chat message does, so a call adds no way to change the
// egg. Design: plan/40-calls.md.
import { CALL_HELPER_MODEL, CALL_LIMITS, PHONE_HATCHLING, type CallRecord, type CallRing, type CallRung } from "@egg/schema";
import { drawerRunner, type DrawerRunner } from "@egg/voice/drawer";
import { addCall, addHelper, answered, callsSince, endCall, getCall, keepLine, listCalls, nowOwner, openCalls, ringsSince, setSeconds, takeLines, type CallWho } from "../store/calls.ts";
import { askedOf, getChannel, pairChat } from "../store/channels.ts";
import { byChat, getMeta as peopleMeta } from "../store/contacts.ts";
import type { Sql } from "../store/sql.ts";
import { asRecord, asText, SendRefused, ChannelError, parseJson, splitText, type Creds, type To } from "./adapter.ts";
import { optionsOf } from "./cards.ts";
import { choiceDigit, CHOICES, ownerUpdate, ownerVoice, sessionFor, TOOL_NAMES, type Choice } from "./call-session.ts";
import { TELNYX_TRUNK } from "./telnyx.ts";

const SESSIONS = "https://api.openai.com/v1/live/sessions";
/** How often the Hub looks at a live call: to end one that has run too long, and to attach again after a restart. */
export const TICK_MS = 10_000;
/** A call to a contact ends this long after they last spoke, or this long after pick-up if they never did. */
const QUIET_MS = 12_000;
const UNHEARD_MS = 60_000;
/** An append takes 500 tokens at most. A long reply is said in a few pieces, and no more. */
const SAY_MAX = 1400;
const SAY_PARTS = 4;
const TRIES = 3;

export type SocketLike = { send(text: string): void; close(code?: number): void; addEventListener(type: "message" | "close" | "error", fn: (event: { data?: unknown }) => void): void };

/** The socket as a worker opens it: an upgrade asked for with fetch, so it can carry the key in a header. */
export async function workerSocket(url: string, headers: Record<string, string>): Promise<SocketLike> {
  const response = await fetch(url.replace(/^wss:/, "https:"), { headers: { ...headers, Upgrade: "websocket" } });
  const socket = response.webSocket;
  if (!socket) throw new Error(`no socket: ${response.status}`);
  socket.accept();
  return socket as unknown as SocketLike;
}

export type CallsDeps = {
  sql: Sql;
  fetcher: typeof fetch;
  /** The OpenAI key from Settings. It must belong to the project the calls land in. */
  key(): Promise<string | null>;
  socket(url: string, headers: Record<string, string>): Promise<SocketLike>;
  /** The voice's model: one setting. */
  model(): string;
  /** Opal's name. */
  hatchling(): Promise<string>;
  /** What the owner typed for the channel, opened. */
  creds(): Promise<Creds | null>;
  /** Words heard on a call, as a text from that number: the owner's go to the hatchling, a contact's to the owner as data. */
  said(chat: string, text: string, id: string): Promise<void>;
  /** A line to the owner, on the channel they last used. */
  tell(text: string): Promise<boolean>;
  /** A call began, changed or ended. */
  nudge(): void;
  wakeAt(ms: number): Promise<void>;
  background?(work: Promise<void>): void;
  sleep(ms: number): Promise<void>;
  now(): Date;
};

type Live = { id: string; socket: SocketLike | null; runner: DrawerRunner; seq: number; digits: string; tries: number; said: string; heardAt: number; asks: number; fails: number; ending: boolean; seen: Set<string>; counted: Set<string> };
type Paired = { ok: true } | { ok: false; left: number };
const num = (value: unknown): number => (typeof value === "number" && Number.isFinite(value) ? value : 0);

export class Calls {
  readonly #d: CallsDeps;
  readonly #live = new Map<string, Live>();
  constructor(deps: CallsDeps) { this.#d = deps; }

  list(): CallRecord[] { return listCalls(this.#d.sql, this.#d.now()); }

  /** The number is ringing at OpenAI. Only the paired number is let in, or any number while a pairing code is live. */
  async incoming(e: { session: string; chat: string | null }): Promise<void> {
    const { sql } = this.#d;
    const now = this.#d.now();
    const row = getChannel(sql, "call");
    const owner = !!e.chat && e.chat === row?.chat;
    const code = !!row?.code && !!row.code_expires && Date.parse(row.code_expires) > now.getTime();
    // A contact is rung, never answered: they cannot pair either.
    const pairing = !owner && !!e.chat && code && !byChat(sql, "call", e.chat);
    if ((!owner && !pairing) || openCalls(sql).length > 0 || callsSince(sql, now) >= CALL_LIMITS.perDay) return void (await this.#api(`${encodeURIComponent(e.session)}/reject`, { status_code: 486 }));
    const who: CallWho = owner ? "owner" : "pairing";
    const model = this.#d.model();
    const session = { type: "live", ...sessionFor(who, { model, hatchling: await this.#name(), owner: this.#owner(), name: "" }) };
    if (!(await this.#api(`${encodeURIComponent(e.session)}/accept`, { session })).ok) return;
    addCall(sql, { id: e.session, dir: "in", who, chat: e.chat!, name: this.#owner() || "You", text: null, state: "live", model, helper: CALL_HELPER_MODEL }, now);
    await this.#attach(e.session);
    const live = this.#live.get(e.session);
    if (owner && live) this.#kept(live);
    this.#changed();
  }

  /** What a channel sends: said on the owner's live call, kept for their next one, or a call to a contact with it. */
  async send(creds: Creds, to: To, text: string): Promise<void> {
    const { sql } = this.#d;
    const open = openCalls(sql).find((c) => c.chat === to.chat && c.who === "owner" && c.state === "live");
    if (open) {
      if (!this.#live.get(open.id)?.socket) await this.#attach(open.id);
      const live = this.#live.get(open.id);
      if (live?.socket) return this.#say(live, text);
    }
    // Nothing for the owner ever makes the phone ring by itself.
    if (getChannel(sql, "call")?.chat === to.chat) return keepLine(sql, text, this.#d.now());
    await this.#dial("contact", to.chat, text, creds, false);
  }

  /** A hatchling rings the owner, with one line to say when they pick up. */
  async ring(a: CallRing): Promise<CallRung> {
    const { sql } = this.#d;
    const row = getChannel(sql, "call");
    if (!row?.chat) return { ok: false, error: "No phone is paired." };
    const text = a.hatchling !== PHONE_HATCHLING && a.by ? `From ${a.by}: ${a.text}` : a.text;
    const open = openCalls(sql).find((c) => c.who === "owner");
    const live = open ? this.#live.get(open.id) : undefined;
    if (open && live?.socket && open.state === "live") { this.#say(live, text); return { ok: true, id: open.id }; }
    if (ringsSince(sql, this.#d.now()) >= CALL_LIMITS.ringsPerDay) return { ok: false, error: "The owner has been rung three times today. Say it another way." };
    const creds = await this.#d.creds();
    if (!creds) return { ok: false, error: "Calls are not set up." };
    try {
      return { ok: true, id: await this.#dial("owner", row.chat, text, creds, true) };
    } catch (cause) {
      return { ok: false, error: (cause as Error).message.slice(0, 200) };
    }
  }

  async hangUp(id: string, reason: string): Promise<void> {
    await this.#api(`${encodeURIComponent(id)}/hangup`);
    await this.#end(id, reason);
  }

  /** The Hub's alarm, while any call is open. */
  async tick(): Promise<void> {
    const { sql } = this.#d;
    const now = this.#d.now().getTime();
    for (const row of openCalls(sql)) {
      const live = this.#live.get(row.id);
      if (row.state === "ringing") {
        if (now - Date.parse(row.at) >= CALL_LIMITS.ringMs) await this.hangUp(row.id, "no answer");
        else if (!live?.socket) await this.#again(row.id);
        continue;
      }
      const up = now - Date.parse(row.answered_at ?? row.at);
      const over = row.who === "owner" ? up >= CALL_LIMITS.ownerMs : row.who === "pairing" ? up >= CALL_LIMITS.pairingMs
        : up >= CALL_LIMITS.contactMs || (live?.heardAt ? now - live.heardAt >= QUIET_MS : up >= UNHEARD_MS);
      if (!over) { if (!live?.socket) await this.#again(row.id); continue; }
      if (live?.ending) continue;
      if (row.who === "owner" && live?.socket) {
        live.ending = true;
        this.#say(live, "That is thirty minutes. Call again to go on.");
        this.#later(6000, () => this.hangUp(row.id, "limit"));
      } else await this.hangUp(row.id, row.who === "contact" ? "done" : "limit");
    }
    if (openCalls(sql).length) await this.#d.wakeAt(now + TICK_MS);
  }

  async #dial(who: "owner" | "contact", chat: string, text: string, creds: Creds, asked: boolean): Promise<string> {
    const { sql } = this.#d;
    const now = this.#d.now();
    if (openCalls(sql).length) throw new SendRefused("Another call is going on");
    if (callsSince(sql, now) >= CALL_LIMITS.perDay) throw new ChannelError("Enough calls for today");
    if (text.length > 1200) throw new ChannelError("Too long to say on a call");
    if (!creds.user || !creds.pass || !creds.number) throw new ChannelError("Calls out are not set up");
    const model = this.#d.model();
    const name = who === "contact" ? (byChat(sql, "call", chat)?.name ?? chat) : this.#owner() || "You";
    const session = sessionFor(who, { model, hatchling: await this.#name(), owner: this.#owner(), name });
    const made = await this.#api("", { session, transport: { type: "sip", destination: chat, trunk: { provider_url: TELNYX_TRUNK, auth: { type: "digest", username: creds.user, password: creds.pass }, caller_number: creds.number } } });
    const id = asText(asRecord(made.data.session)?.id);
    if (!made.ok || !id) throw new ChannelError(`OpenAI: ${made.said}`.slice(0, 200));
    addCall(sql, { id, dir: "out", who, chat, name, text, state: "ringing", model, helper: who === "owner" ? CALL_HELPER_MODEL : null, asked }, now);
    // Without the socket nobody would know it was picked up.
    if (!(await this.#attach(id))) {
      await this.hangUp(id, "lost");
      throw new ChannelError("The call could not be followed");
    }
    this.#changed();
    return id;
  }

  async #api(path: string, body?: unknown): Promise<{ ok: boolean; data: Record<string, unknown>; said: string }> {
    const key = await this.#d.key();
    if (!key) return { ok: false, data: {}, said: "no OpenAI key" };
    const response = await this.#d.fetcher(path ? `${SESSIONS}/${path}` : SESSIONS, {
      method: "POST", headers: { authorization: `Bearer ${key}`, ...(body === undefined ? {} : { "content-type": "application/json" }) }, ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    }).catch(() => null);
    const data = parseJson((await response?.text().catch(() => "")) ?? "") ?? {};
    return { ok: !!response?.ok, data, said: asText(asRecord(data.error)?.message) ?? String(response?.status ?? "no answer") };
  }

  #fresh(id: string): Live {
    const live: Live = { id, socket: null, runner: null as unknown as DrawerRunner, seq: 0, digits: "", tries: 0, said: "", heardAt: 0, asks: 0, fails: 0, ending: false, seen: new Set(), counted: new Set() };
    // The same loop the page runs for the drawer: every call answered, then the response resumed.
    live.runner = drawerRunner({ send: (type, body) => this.#send(live, type, body), onToolCall: (name, args) => this.#tool(live, name, asRecord(args) ?? {}), onEvent: () => undefined, allowed: TOOL_NAMES });
    return live;
  }

  async #attach(id: string): Promise<boolean> {
    const live = this.#live.get(id) ?? this.#fresh(id);
    this.#live.set(id, live);
    const key = await this.#d.key();
    if (!key) return false;
    try {
      const socket = await this.#d.socket(`wss://api.openai.com/v1/live/sessions/${encodeURIComponent(id)}/attach`, { authorization: `Bearer ${key}` });
      live.socket = socket;
      socket.addEventListener("message", (m) => {
        const event = typeof m.data === "string" ? parseJson(m.data) : null;
        if (event) this.#track(this.#on(live, event));
      });
      const gone = () => { if (live.socket === socket) live.socket = null; };
      socket.addEventListener("close", gone);
      socket.addEventListener("error", gone);
      return true;
    } catch {
      return false;
    }
  }

  /** The socket is gone, or the object was restarted mid-call. Three failures and the call is taken as lost. */
  async #again(id: string): Promise<void> {
    const ok = await this.#attach(id);
    const live = this.#live.get(id)!;
    if (ok) live.fails = 0;
    else if (++live.fails >= 3) await this.#end(id, "lost");
  }

  #send(live: Live, type: string, body: Record<string, unknown> = {}): void {
    try { live.socket?.send(JSON.stringify({ type, event_id: `egg_${++live.seq}`, ...body })); } catch { /* The socket went: the alarm attaches again. */ }
  }

  /** Spoken in the voice's own words. */
  #say(live: Live, text: string): void {
    for (const part of splitText(text, SAY_MAX).slice(0, SAY_PARTS)) this.#send(live, "session.commentary.append", { delegation_id: null, content: part });
  }

  #kept(live: Live): void {
    const lines = takeLines(this.#d.sql, this.#d.now());
    if (lines.length) this.#say(live, `While you were away:\n${lines.join("\n")}`);
  }

  async #on(live: Live, event: Record<string, unknown>): Promise<void> {
    const { sql } = this.#d;
    // Attaching replays the last seconds: an event is taken once.
    const eid = asText(event.event_id);
    if (eid) {
      if (live.seen.has(eid)) return;
      if (live.seen.size > 4000) live.seen.clear();
      live.seen.add(eid);
    }
    const row = getCall(sql, live.id);
    if (!row || row.state === "ended") return;
    const now = this.#d.now();
    switch (event.type) {
      case "response.event": {
        const inner = asRecord(event.event);
        if (!inner || typeof inner.type !== "string") return;
        live.runner.handle(String(event.delegation_id ?? ""), inner as { type: string });
        const r = asRecord(inner.response);
        const usage = asRecord(r?.usage);
        const rid = asText(r?.id);
        if (!usage || !/^response\.(completed|done|incomplete)$/.test(inner.type) || (rid && live.counted.has(rid))) return;
        if (rid) live.counted.add(rid);
        const cached = num(asRecord(usage.input_tokens_details)?.cached_tokens);
        return addHelper(sql, live.id, Math.max(0, num(usage.input_tokens) - cached), num(usage.output_tokens), cached);
      }
      case "session.input_transcript.delta":
        // Only a contact's words are kept here: the owner's reach the hatchling through `ask`.
        if (row.who !== "contact" || !row.answered_at || typeof event.delta !== "string") return;
        live.said = (live.said + event.delta).slice(0, 2000);
        live.heardAt = now.getTime();
        return;
      case "session.delegation.created": {
        // On a call to a contact the voice has nobody behind it. It is told so at once, so it is never left waiting.
        const d = asRecord(event.delegation);
        if (row.who === "contact" && d?.target === "client" && asText(d.id)) this.#send(live, "session.commentary.append", { delegation_id: d.id, content: "You can only pass their words on. Say so, and say goodbye." });
        return;
      }
      case "session.usage.updated":
        return setSeconds(sql, live.id, num(asRecord(event.usage)?.seconds));
      case "transport.dtmf.received": {
        const digit = asText(event.event) ?? "";
        if (row.who !== "pairing" || !/^\d$/.test(digit)) return;
        live.digits += digit;
        if (live.digits.length < 6) return;
        const tried = live.digits;
        live.digits = "";
        const paired = await this.#pair(live, tried);
        return this.#say(live, paired.ok ? "Paired. Say anything." : paired.left ? "That is not the code. Try again." : "That is not the code.");
      }
      case "transport.answered":
        answered(sql, live.id, now);
        // To a contact the words are exact. To the owner the voice says it its own way, then what was kept.
        if (row.who === "contact") this.#send(live, "session.instructions.append", { delegation_id: null, content: `They have picked up. Say now, word for word:\n${row.text ?? ""}` });
        else { if (row.text) this.#say(live, row.text); this.#kept(live); }
        return this.#changed();
      case "transport.failed":
        return this.#end(live.id, asText(asRecord(event.error)?.code) ?? "failed");
      case "session.closed":
        setSeconds(sql, live.id, num(asRecord(event.usage)?.seconds));
        return this.#end(live.id, asText(event.reason) ?? "closed");
    }
  }

  /** The helper's tools. On a call with the owner: ask, decide, hang up. Before that, only the code. */
  async #tool(live: Live, name: string, args: Record<string, unknown>): Promise<unknown> {
    const { sql } = this.#d;
    const call = getCall(sql, live.id);
    if (!call || call.state === "ended") throw new Error("the call has ended");
    if (name === "pair") {
      const paired = await this.#pair(live, String(args.digits ?? "").replace(/\D/g, ""));
      return paired.ok ? { status: "paired" } : { error: paired.left ? "That is not the code. They can try again." : "That is not the code. The call is ending." };
    }
    if (call.who !== "owner") throw new Error("the line is not paired yet");
    const id = `${live.id}:${this.#d.now().getTime()}:${++live.asks}`;
    if (name === "ask") {
      const text = String(args.text ?? "").trim().slice(0, 4000);
      if (!text) throw new Error("text: say what they asked");
      await this.#d.said(call.chat, text, id);
      return { status: "passed on", note: "The answer is spoken when it arrives." };
    }
    if (name === "decide") {
      const choice = args.choice as Choice;
      if (!CHOICES.includes(choice)) throw new Error("choice: once, always, deny or send");
      const waiting = askedOf(getChannel(sql, "call"), this.#d.now()).at(-1);
      if (!waiting) return { error: "Nothing is waiting for an answer." };
      const digit = choiceDigit(choice, optionsOf(waiting).length);
      if (!digit) return { error: "This card has no always. Ask them again." };
      await this.#d.said(call.chat, digit, id);
      return { status: "answered" };
    }
    if (name === "hang_up") {
      // The goodbye is said first.
      this.#later(2500, () => this.hangUp(live.id, "goodbye"));
      return { status: "ending" };
    }
    throw new Error(`unknown tool: ${name}`);
  }

  /** The code on the owner's screen, keyed or said. Right, and this number is the owner's from here on. */
  async #pair(live: Live, digits: string): Promise<Paired> {
    const { sql } = this.#d;
    const call = getCall(sql, live.id);
    const row = getChannel(sql, "call");
    if (!call || call.who !== "pairing") return { ok: false, left: 0 };
    const good = !!row?.code && !!row.code_expires && Date.parse(row.code_expires) > this.#d.now().getTime() && digits.slice(-6) === row.code;
    if (!good) {
      const left = Math.max(0, TRIES - ++live.tries);
      if (!left) this.#later(2500, () => this.hangUp(live.id, "wrong code"));
      return { ok: false, left };
    }
    pairChat(sql, "call", call.chat, {});
    nowOwner(sql, live.id, this.#owner() || "You");
    this.#send(live, "session.update", { session: ownerUpdate() });
    this.#send(live, "session.instructions.append", { delegation_id: null, content: ownerVoice(await this.#name()) });
    this.#changed();
    return { ok: true };
  }

  async #end(id: string, reason: string): Promise<void> {
    const { sql } = this.#d;
    const row = getCall(sql, id);
    const live = this.#live.get(id);
    this.#live.delete(id);
    live?.runner.stop();
    try { live?.socket?.close(1000); } catch { /* It is closed. */ }
    if (!row || !endCall(sql, id, reason, this.#d.now())) return;
    if (row.who === "contact") {
      // What they said is passed on as data, like a written reply. Silence after no pick-up is told too.
      const reply = (live?.said ?? "").replace(/\s+/g, " ").trim();
      if (reply) await this.#d.said(row.chat, reply.slice(0, 1000), `${id}:reply`).catch(() => undefined);
      else if (!row.answered_at) await this.#d.tell(`${row.name} did not pick up.`).catch(() => false);
    }
    this.#changed();
  }

  #owner(): string { return peopleMeta(this.#d.sql, "owner") ?? ""; }
  #name(): Promise<string> { return this.#d.hatchling().then((n) => n || "Opal", () => "Opal"); }
  #track(work: Promise<unknown>): void {
    const quiet = work.then(() => undefined, () => undefined);
    this.#d.background?.(quiet);
  }
  #later(ms: number, then: () => Promise<void>): void { this.#track(this.#d.sleep(ms).then(then)); }
  #changed(): void {
    this.#d.nudge();
    this.#track(this.#d.wakeAt(this.#d.now().getTime() + TICK_MS));
  }
}
