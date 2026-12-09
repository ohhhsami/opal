// One phone's sealed channel to this Mac, through the room. The phone says `hi` signed with its pinned device key;
// the Mac says `hey` signed with its host key; each way then has its own AES-GCM key and a counter that only goes up.
// What the phone asks is asked of Opal on this Mac, limited as a private link is. plan/57-phone-app.md.
import { linkCarries } from "@egg/schema";
import { heyText, hiText, type MacHey, type MacSays, type PhoneHi, type PhoneSays } from "@egg/schema/mobile";
import { channelKeys, newExchange, Opener, Sealer, signText, verifyDevice } from "@egg/schema/mobile-seal";
import type { HostKey, KeptPhone } from "./store.ts";

/** What an answer may be before it is too big to send back sealed in one frame. */
export const ANSWER_MAX = 512 * 1024;
const METHODS = ["GET", "POST", "PUT", "PATCH", "DELETE"];

export type ChannelDeps = {
  host: HostKey;
  /** The phone the room says this is: a phone of this Mac's own, or null. */
  phone: KeptPhone | null;
  /** Says a frame to the phone, through the room. */
  say(m: string): void;
  /** Opal's own address on this Mac, null while it is not serving. */
  base(): string | null;
  /** Ends the session, as the Mac refusing it. */
  end(): void;
  ask?: typeof fetch;
};

export class Channel {
  #d: ChannelDeps;
  #seal: Sealer | null = null;
  #open: Opener | null = null;
  #queue: Promise<void> = Promise.resolve();

  constructor(deps: ChannelDeps) { this.#d = deps; }

  get sealed(): boolean { return !!this.#seal; }
  get phoneId(): string | null { return this.#d.phone?.id ?? null; }

  /** Frames are taken one at a time, in the order they came. */
  heard(m: string): Promise<void> {
    this.#queue = this.#queue.then(() => this.#take(m)).catch(() => undefined);
    return this.#queue;
  }

  /** Sends a sealed message once the channel is open. */
  async send(message: MacSays): Promise<boolean> {
    if (!this.#seal) return false;
    this.#d.say(await this.#seal.seal(message));
    return true;
  }

  async #take(m: string): Promise<void> {
    if (!this.#open) return this.#hello(m);
    const said = await this.#open.open<PhoneSays>(m);
    if (!said) return; // changed, replayed or not ours: dropped without a word
    if (said.t === "ask") await this.#ask(said);
  }

  async #hello(m: string): Promise<void> {
    const { host, phone } = this.#d;
    let hi: PhoneHi;
    try { hi = JSON.parse(m) as PhoneHi; } catch { return this.#no(); }
    if (hi?.t !== "hi" || !phone || hi.device !== phone.id || typeof hi.e !== "string" || typeof hi.nonce !== "string" || hi.nonce.length < 16) return this.#no();
    if (!(await verifyDevice(phone.pub, hiText(host.mac, phone.id, hi.e, hi.nonce), hi.sig))) return this.#no();
    const mine = await newExchange();
    const keys = await channelKeys(mine.key, hi.e, hi.nonce).catch(() => null);
    if (!keys) return this.#no();
    const hey: MacHey = { t: "hey", e: mine.pub, sig: await signText(host.key, heyText(host.mac, phone.id, hi.e, mine.pub, hi.nonce)) };
    this.#d.say(JSON.stringify(hey));
    this.#seal = new Sealer(keys.m2p);
    this.#open = new Opener(keys.p2m);
    await this.send({ t: "keys", push: phone.push });
  }

  #no(): void {
    this.#d.say(JSON.stringify({ t: "no" } satisfies MacHey));
    this.#d.end();
  }

  async #ask(asked: Extract<PhoneSays, { t: "ask" }>): Promise<void> {
    const id = String(asked.id ?? "").slice(0, 40);
    const method = String(asked.method ?? "").toUpperCase(), path = String(asked.path ?? "");
    const base = this.#d.base();
    const refuse = (status: number, error: string) => this.send({ t: "res", id, status, body: JSON.stringify({ error }), type: "application/json" });
    if (!METHODS.includes(method) || !linkCarries(path)) return void (await refuse(403, "Not from a phone"));
    if (!base) return void (await refuse(503, "Starting"));
    try {
      const body = typeof asked.body === "string" && method !== "GET" ? asked.body : undefined;
      const res = await (this.#d.ask ?? fetch)(base + path, {
        method, body, redirect: "manual",
        headers: body === undefined ? {} : { "content-type": "application/json" },
      });
      const text = await res.text();
      if (text.length > ANSWER_MAX) return void (await refuse(413, "Too big for a phone"));
      await this.send({ t: "res", id, status: res.status, body: text, type: res.headers.get("content-type") ?? undefined });
    } catch {
      await refuse(502, "Opal did not answer");
    }
  }
}
