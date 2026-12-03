// LINE, through its Messaging API (developers.line.biz, checked 2026-11-26). LINE calls the worker for each message,
// signed with the channel secret. A reply within a minute uses the call's own reply token, which is free. Anything
// later is a push, which LINE counts against the account's monthly messages.
// A voice note comes in as an audio message whose bytes are at api-data.line.me. One goes out as an address LINE
// fetches (MP3 or M4A, with its length), so the worker keeps it for ten minutes. Checked 2026-12-04.
import { asRecord, asText, call, ChannelError, parseJson, pictureAt, soundAt, splitText, type Adapter, type Button, type Creds, type Incoming, type Received, type Ref, type To } from "./adapter.ts";
import { base64, hmac, sameSig } from "./sign.ts";

const API = "https://api.line.me";
/** Where the bytes of what a person sent are. */
const DATA = "https://api-data.line.me";
/** LINE's limit for one text. */
export const MAX_TEXT = 5000;
/** A reply token is good for a minute. */
const REPLY_MS = 50_000;
const TOKEN_MS = 10 * 60_000;
/** The text over a row of buttons. */
const TEMPLATE_TEXT = 160;

export function parseLine(body: string): Incoming[] {
  const events = parseJson(body)?.events;
  if (!Array.isArray(events)) return [];
  const out: Incoming[] = [];
  for (const raw of events) {
    const e = asRecord(raw);
    const source = asRecord(e?.source);
    const id = asText(e?.webhookEventId);
    const chat = source?.type === "user" ? asText(source.userId) : null;
    if (!e || !id || !chat || e.mode === "standby") continue;
    const reply = asText(e.replyToken);
    const ref: Ref = reply ? { reply, at: String(typeof e.timestamp === "number" ? e.timestamp : 0) } : {};
    if (e.type === "postback") {
      const data = asText(asRecord(e.postback)?.data);
      if (data) out.push({ kind: "button", id, chat, data, ref });
    } else if (e.type === "message") {
      const message = asRecord(e.message);
      const text = message?.type === "text" ? asText(message.text)?.trim() : null;
      const heard = message?.type === "audio" && asRecord(message.contentProvider)?.type === "line" ? asText(message.id) : null;
      if (heard) out.push({ kind: "voice", id, chat, voice: { message: heard }, seconds: typeof message!.duration === "number" ? Math.round(message!.duration / 1000) : 0, ref });
      else out.push(text ? { kind: "text", id, chat, text: text.slice(0, 8000), ref } : { kind: "other", id, chat });
    }
  }
  return out;
}

const template = (text: string, buttons: Button[]): unknown => ({
  type: "template", altText: text.slice(0, 400),
  template: { type: "buttons", text: text.slice(0, TEMPLATE_TEXT), actions: buttons.map((b) => ({ type: "postback", label: b.text.slice(0, 20), data: b.data, displayText: b.text })) },
});

export function line(fetcher: typeof fetch = fetch, now: () => number = Date.now): Adapter {
  const tokens = new Map<string, { token: string; at: number }>();
  /** A token good for fifteen minutes, made from the channel's id and secret. Nothing long-lived is kept. */
  const token = async (creds: Creds): Promise<string> => {
    const held = tokens.get(creds.id ?? "");
    if (held && now() - held.at < TOKEN_MS) return held.token;
    const body = new URLSearchParams({ grant_type: "client_credentials", client_id: creds.id ?? "", client_secret: creds.secret ?? "" });
    const made = await call(fetcher, "LINE", `${API}/oauth2/v3/token`, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: body.toString() });
    const value = asText(made.access_token);
    if (!value) throw new ChannelError("LINE: no token");
    tokens.set(creds.id ?? "", { token: value, at: now() });
    return value;
  };
  const api = async (creds: Creds, method: string, path: string, body?: unknown): Promise<Record<string, unknown>> =>
    call(fetcher, "LINE", `${API}${path}`, { method, headers: { authorization: `Bearer ${await token(creds)}`, "content-type": "application/json" }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  /** Up to five at a time. A reply token works once: when it has been used or has run out, the same go as a push. */
  const deliver = async (creds: Creds, to: To, messages: unknown[]): Promise<void> => {
    for (let i = 0; i < messages.length; i += 5) {
      const batch = messages.slice(i, i + 5);
      const fresh = i === 0 && to.ref.reply && now() - Number(to.ref.at ?? 0) < REPLY_MS;
      if (fresh && (await api(creds, "POST", "/v2/bot/message/reply", { replyToken: to.ref.reply, messages: batch }).then(() => true, () => false))) continue;
      await api(creds, "POST", "/v2/bot/message/push", { to: to.chat, messages: batch });
    }
  };
  return {
    buttons: true,
    buttonBytes: 300,
    async connect(fields, hook) {
      // The worker's own address is kept: a voice note is sent as an address under it.
      const creds = { id: fields.id!, secret: fields.secret!, origin: new URL(hook).origin };
      const me = await api(creds, "GET", "/v2/bot/info");
      await api(creds, "PUT", "/v2/bot/channel/webhook/endpoint", { endpoint: hook });
      const set = await api(creds, "GET", "/v2/bot/channel/webhook/endpoint");
      if (set.active === false) throw new ChannelError("Turn on Use webhook in LINE's console, then connect again");
      return { bot: asText(me.displayName) ?? "LINE", creds, shown: { basic: (asText(me.basicId) ?? "").replace(/^@/, "") } };
    },
    async receive(hooked, creds): Promise<Received | null> {
      if (!creds?.secret) return null;
      const expected = base64(await hmac("SHA-256", creds.secret, hooked.body));
      if (!(await sameSig(hooked.headers["x-line-signature"], expected))) return null;
      return { events: parseLine(hooked.body) };
    },
    async send(creds, to, text, buttons = []) {
      const parts = splitText(text, MAX_TEXT);
      const messages: unknown[] = parts.map((part) => ({ type: "text", text: part }));
      if (buttons.length) {
        // Short enough, the words sit over the buttons. Longer, they come first and the buttons stand alone.
        const last = parts.at(-1) ?? "";
        if (parts.length === 1 && last.length <= TEMPLATE_TEXT) messages[0] = template(last, buttons);
        else messages.push(template("Your answer", buttons));
      }
      await deliver(creds, to, messages);
    },
    async hear(creds, voice) {
      return soundAt(fetcher, `${DATA}/v2/bot/message/${encodeURIComponent(voice.message ?? "")}/content`, { headers: { authorization: `Bearer ${await token(creds)}` } }, "audio/mp4");
    },
    async speak(creds, to, note, text) {
      // A bot connected before voice notes has no address to give. The caller then sends the words.
      if (!creds.origin || note.ms <= 0) throw new ChannelError("LINE: no address for a voice note");
      await deliver(creds, to, [{ type: "audio", originalContentUrl: `${creds.origin}${await note.keep()}`, duration: note.ms }, ...splitText(text, MAX_TEXT).slice(0, 4).map((part) => ({ type: "text", text: part }))]);
    },
    async typing(creds, to) {
      await api(creds, "POST", "/v2/bot/chat/loading/start", { chatId: to.chat, loadingSeconds: 20 });
    },
    // The profile's picture address is public. "/small" is its small size.
    async picture(creds, chat) {
      const profile = await api(creds, "GET", `/v2/bot/profile/${encodeURIComponent(chat)}`).catch(() => null);
      const url = asText(profile?.pictureUrl);
      return url ? pictureAt(fetcher, `${url}/small`) : null;
    },
    // On a computer this shows a code to scan, which adds the account as a friend. The pairing code is then typed.
    link: (_bot, shown) => (shown.basic ? `https://line.me/R/ti/p/%40${shown.basic}` : null),
  };
}
