// Telegram, through its Bot API (10.5, checked 2026-11-26). A webhook brings updates in; plain HTTPS calls send replies.
// Nothing stays connected. The token is only ever in the address of a call to api.telegram.org.

const API = "https://api.telegram.org";
/** Telegram's limit for one message. */
export const MAX_TEXT = 4096;

export type Button = { text: string; data: string };

/** What an update means to Egg. Anything that is not a private text or a button press is "other". */
export type Incoming =
  | { kind: "text"; update: number; chat: string; text: string }
  | { kind: "button"; update: number; chat: string; data: string; query: string; message: number | null }
  | { kind: "other"; update: number; chat: string | null };

type Chat = { id?: unknown; type?: unknown };
type Message = { message_id?: unknown; chat?: Chat; text?: unknown };
type Update = { update_id?: unknown; message?: Message; callback_query?: { id?: unknown; data?: unknown; message?: Message } };

const privateChat = (chat: Chat | undefined): string | null => (chat && chat.type === "private" && (typeof chat.id === "number" || typeof chat.id === "string") ? String(chat.id) : null);

/** null for something that is not an update at all. A group, a channel or an edit is "other" with no chat. */
export function parseUpdate(raw: unknown): Incoming | null {
  const u = raw as Update | null;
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
  const chat = privateChat(u.message?.chat);
  if (chat && typeof u.message?.text === "string" && u.message.text.trim()) return { kind: "text", update, chat, text: u.message.text.trim().slice(0, 8000) };
  return { kind: "other", update, chat };
}

/** Cuts a long reply at a paragraph, a line or a space, so no piece passes Telegram's limit. */
export function splitText(text: string, max = MAX_TEXT): string[] {
  const parts: string[] = [];
  let rest = text.trim();
  while (rest.length > max) {
    const window = rest.slice(0, max);
    const cut = [window.lastIndexOf("\n\n"), window.lastIndexOf("\n"), window.lastIndexOf(" ")].find((i) => i > max / 2) ?? max;
    parts.push(rest.slice(0, cut).trim());
    rest = rest.slice(cut).trim();
  }
  if (rest) parts.push(rest);
  return parts;
}

export class TelegramError extends Error {}

export class Telegram {
  readonly #token: string;
  readonly #fetch: typeof fetch;

  constructor(token: string, fetcher: typeof fetch = fetch) {
    this.#token = token;
    this.#fetch = fetcher;
  }

  async call<T>(method: string, body: Record<string, unknown> = {}): Promise<T> {
    const response = await this.#fetch(`${API}/bot${this.#token}/${method}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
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
    const parts = splitText(text);
    for (const [i, part] of parts.entries()) {
      const last = i === parts.length - 1 && buttons.length > 0;
      await this.call("sendMessage", { chat_id: chat, text: part, ...(last ? { reply_markup: { inline_keyboard: [buttons.map((b) => ({ text: b.text, callback_data: b.data }))] } } : {}) });
    }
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
