// Telegram, through its Bot API (10.5, checked 2026-12-04). A webhook brings updates in; plain HTTPS calls send replies.
// Nothing stays connected. The token is only ever in the address of a call to api.telegram.org.
// A voice note comes in as Ogg Opus, fetched with getFile (20 MB at most), and goes out with sendVoice, which takes MP3.

import { sameSecret } from "../auth.ts";
import { ChannelError, pictureAt, soundAt, splitText, VOICE_BYTES, type Adapter, type Button, type Incoming, type Sound } from "./adapter.ts";

const API = "https://api.telegram.org";
/** Telegram's limit for one message. */
export const MAX_TEXT = 4096;

/** A voice note's caption. */
const MAX_CAPTION = 1024;

/** What an update means to Egg. Anything that is not a private text, a voice note or a button press is "other". */
export type Update =
  | { kind: "text"; update: number; chat: string; text: string }
  | { kind: "voice"; update: number; chat: string; file: string; seconds: number; forwarded: boolean }
  | { kind: "button"; update: number; chat: string; data: string; query: string; message: number | null }
  | { kind: "other"; update: number; chat: string | null };

type Chat = { id?: unknown; type?: unknown };
type Message = { from?:{is_bot?:boolean}; date?:number; message_id?: unknown; chat?: Chat; text?: unknown; voice?: { file_id?: unknown; duration?: unknown; file_size?: unknown }; forward_origin?: unknown };
type Raw = { update_id?: unknown; message?: Message; callback_query?: { id?: unknown; data?: unknown; message?: Message } };

const privateChat = (chat: Chat | undefined): string | null => (chat && chat.type === "private" && (typeof chat.id === "number" || typeof chat.id === "string") ? String(chat.id) : null);

/** null for something that is not an update at all. A group, a channel or an edit is "other" with no chat. */
export function parseUpdate(raw: unknown): Update | null {
  const u = raw as Raw | null;
  if (!u || typeof u !== "object" || typeof u.update_id !== "number") return null;
  const update = u.update_id;
  if (u.callback_query) {
    const chat = privateChat(u.callback_query.message?.chat);
    const { id, data } = u.callback_query;
    if (chat && typeof id === "string" && typeof data === "string") {
      const message = u.callback_query.message?.message_id;
      return { kind: "button", update, chat, data, query: id, message: typeof message === "number" ? message : null };
    }
    return { kind: "other", update, chat: null };
  }
  if (u.message?.from?.is_bot) return {kind:"other",update,chat:null};
  const chat = privateChat(u.message?.chat);
  if (chat && typeof u.message?.text === "string" && u.message.text.trim()) return { kind: "text", update, chat, text: u.message.text.trim().slice(0, 8000) };
  const voice = u.message?.voice;
  // One too big to fetch is "other": the owner is told what a chat takes.
  if (chat && voice && typeof voice.file_id === "string" && !(typeof voice.file_size === "number" && voice.file_size > VOICE_BYTES)) {
    return { kind: "voice", update, chat, file: voice.file_id, seconds: typeof voice.duration === "number" ? voice.duration : 0, forwarded: !!u.message?.forward_origin };
  }
  return { kind: "other", update, chat };
}

export class TelegramError extends ChannelError {}
export class VoiceRefused extends TelegramError {}

export class Telegram {
  readonly #token: string;
  readonly #fetch: typeof fetch;

  constructor(token: string, fetcher: typeof fetch = fetch) {
    this.#token = token;
    this.#fetch = fetcher;
  }

  async call<T>(method: string, body: Record<string, unknown> = {}): Promise<T> {
    // Workers' global fetch checks its receiver. Calling the saved function as
    // `this.#fetch(...)` binds `this` to this Telegram instance and throws.
    const response = await this.#fetch.call(globalThis, `${API}/bot${this.#token}/${method}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    const data = (await response.json().catch(() => null)) as { ok?: boolean; result?: T; description?: string } | null;
    // The description never holds the token. The address does, so it is never put in an error.
    if (!data?.ok) throw new TelegramError(`Telegram ${method}: ${data?.description ?? response.status}`.slice(0, 200));
    return data.result as T;
  }

  async me(): Promise<{ id: number; username: string }> {
    const me = await this.call<{ id: number; username?: string }>("getMe");
    return { id: me.id, username: me.username ?? "" };
  }

  /** Telegram sends the secret back in a header on every update, which is how the worker knows the caller. */
  async setWebhook(url: string, secret: string): Promise<void> {
    await this.call("setWebhook", { url, secret_token: secret, allowed_updates: ["message", "callback_query"], drop_pending_updates: true });
  }

  async deleteWebhook(): Promise<void> {
    await this.call("deleteWebhook", { drop_pending_updates: true });
  }

  /** Plain text. Buttons, when given, go under the last piece, one row. */
  async send(chat: string, text: string, buttons: Button[] = []): Promise<void> {
    const parts = splitText(text, MAX_TEXT);
    for (const [i, part] of parts.entries()) {
      const last = i === parts.length - 1 && buttons.length > 0;
      await this.call("sendMessage", { chat_id: chat, text: part, ...(last ? { reply_markup: { inline_keyboard: [buttons.map((b) => ({ text: b.text, callback_data: b.data }))] } } : {}) });
    }
  }

  /** A file the bot was sent. Its address holds the token, so it is fetched here. */
  async file(id: string): Promise<Sound | null> {
    const file = await this.call<{ file_path?: string }>("getFile", { file_id: id }).catch(() => null);
    return file?.file_path ? soundAt(this.#fetch, `${API}/file/bot${this.#token}/${file.file_path}`) : null;
  }

  /** A voice note, with its words under it when they fit. */
  async voice(chat: string, sound: Sound, ms: number, text: string): Promise<void> {
    const form = new FormData();
    form.set("chat_id", chat);
    form.set("voice", new Blob([sound.bytes as Uint8Array<ArrayBuffer>], { type: sound.type }), sound.type === "audio/ogg" ? "voice.ogg" : "voice.mp3");
    if (ms > 0) form.set("duration", String(Math.max(1, Math.round(ms / 1000))));
    if (text && text.length <= MAX_CAPTION) form.set("caption", text);
    const response = await this.#fetch.call(globalThis, `${API}/bot${this.#token}/sendVoice`, { method: "POST", body: form });
    const data = (await response.json().catch(() => null)) as { ok?: boolean; description?: string } | null;
    if (data?.ok === false && response.status < 500) throw new VoiceRefused(`Telegram sendVoice: ${data?.description ?? response.status}`.slice(0, 200));
    if (!data?.ok) throw new TelegramError("Voice delivery unconfirmed");
  }

  /** Shows "typing" for a few seconds. Never worth failing over. */
  async typing(chat: string): Promise<void> {
    await this.call("sendChatAction", { chat_id: chat, action: "typing" }).catch(() => undefined);
  }

  /** Ends the spinner on a pressed button. */
  async answer(query: string, text?: string): Promise<void> {
    await this.call("answerCallbackQuery", { callback_query_id: query, ...(text ? { text: text.slice(0, 190) } : {}) }).catch(() => undefined);
  }

  /** Replaces a message of the bot's own, which also takes its buttons away. */
  async edit(chat: string, message: number, text: string): Promise<void> {
    await this.call("editMessageText", { chat_id: chat, message_id: message, text: text.slice(0, MAX_TEXT) }).catch(() => undefined);
  }
}

const toIncoming = (u: Update): Incoming => {
  const id = String(u.update);
  if (u.kind === "text") return { kind: "text", id, chat: u.chat, text: u.text };
  if (u.kind === "voice") return { kind: "voice", id, chat: u.chat, voice: { file: u.file }, seconds: u.seconds, ...(u.forwarded ? { forwarded: true } : {}) };
  if (u.kind === "button") return { kind: "button", id, chat: u.chat, data: u.data, press: u.message === null ? {} : { message: String(u.message) } };
  return { kind: "other", id, chat: u.chat };
};

export function telegram(fetcher: typeof fetch = fetch): Adapter {
  const bot = (creds: { token?: string }) => new Telegram(creds.token ?? "", fetcher);
  return {
    buttons: true,
    buttonBytes: 64,
    async connect(fields, hook) {
      const me = await bot(fields).me();
      const secret = Array.from(crypto.getRandomValues(new Uint8Array(24)), (b) => b.toString(16).padStart(2, "0")).join("");
      await bot(fields).setWebhook(hook, secret);
      return { bot: `@${me.username}`, creds: { token: fields.token!, secret }, shown: { username: me.username } };
    },
    remove: (creds) => bot(creds).deleteWebhook(),
    async receive(hooked, creds) {
      const sent = hooked.headers["x-telegram-bot-api-secret-token"];
      if (!creds?.secret || !sent || !(await sameSecret(sent, creds.secret))) return null;
      let raw: unknown = null;
      try { raw = JSON.parse(hooked.body); } catch { /* Not an update. */ }
      const update = parseUpdate(raw);
      if (!update) return { events: [] };
      // The spinner on a pressed button ends now, whatever the press turns out to mean.
      if (update.kind === "button") await bot(creds).answer(update.query);
      const event=toIncoming(update);
      const seconds=(raw as Raw).message?.date;
      if (event.kind==="text" && typeof seconds==="number" && Number.isFinite(new Date(seconds*1000).getTime())) event.at=new Date(seconds*1000).toISOString();
      return { events: [event] };
    },
    send: (creds, to, text, buttons) => bot(creds).send(to.chat, text, buttons),
    typing: (creds, to) => bot(creds).typing(to.chat),
    hear: (creds, voice) => bot(creds).file(voice.file ?? ""),
    speak: (creds, to, note, text) => bot(creds).voice(to.chat, note, note.ms, text),
    async settle(creds, to, press, text) {
      if (press.message) await bot(creds).edit(to.chat, Number(press.message), text);
      else await bot(creds).send(to.chat, text);
    },
    // The smallest size of the newest photo. Its file address holds the token, so it is fetched here and kept as data.
    async picture(creds, chat) {
      const photos = await bot(creds).call<{ photos?: { file_id: string; width: number }[][] }>("getUserProfilePhotos", { user_id: Number(chat), limit: 1 }).catch(() => null);
      const sizes = photos?.photos?.[0] ?? [];
      const pick = [...sizes].sort((a, b) => a.width - b.width).find((s) => s.width >= 96) ?? sizes[0];
      if (!pick) return null;
      const file = await bot(creds).call<{ file_path?: string }>("getFile", { file_id: pick.file_id }).catch(() => null);
      return file?.file_path ? pictureAt(fetcher, `${API}/file/bot${creds.token ?? ""}/${file.file_path}`) : null;
    },
    // t.me/<bot>?start=<code> arrives as "/start <code>".
    link: (_bot, shown, code) => (shown.username ? `https://t.me/${shown.username}?start=${code}` : null),
  };
}
