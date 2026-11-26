// SMS, through Twilio (twilio.com/docs, checked 2026-11-26). Twilio calls the worker for each text that reaches the
// owner's Twilio number, signed with the account's auth token. Replies are one HTTPS call each. A text has no
// buttons, and every 160 characters is billed.
import { asRecord, asText, call, ChannelError, splitText, type Adapter, type Creds, type Incoming } from "./adapter.ts";
import { base64, hmac, sameSig } from "./sign.ts";

const API = "https://api.twilio.com/2010-04-01";
/** Twilio takes up to 1600 characters in one text. */
export const MAX_TEXT = 1500;
/** An empty answer in Twilio's own format. Plain text here would be sent back to the owner as a text. */
const QUIET = { status: 200, body: "<Response/>", type: "text/xml" };

/** What Twilio signs: the address it was given, then every field's name and value, sorted by name. */
export async function twilioSignature(token: string, url: string, form: URLSearchParams): Promise<string> {
  const fields = [...form.entries()].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  return base64(await hmac("SHA-1", token, url + fields.map(([k, v]) => k + v).join("")));
}

export function parseSms(form: URLSearchParams): Incoming | null {
  const id = form.get("MessageSid");
  const chat = form.get("From");
  // STOP, START and HELP are answered by Twilio itself.
  if (!id || !chat || form.get("OptOutType")) return null;
  const text = (form.get("Body") ?? "").trim();
  return text ? { kind: "text", id, chat, text: text.slice(0, 8000) } : { kind: "other", id, chat };
}

export function sms(fetcher: typeof fetch = fetch): Adapter {
  const api = (creds: Creds, method: string, path: string, form?: Record<string, string>): Promise<Record<string, unknown>> =>
    call(fetcher, "Twilio", `${API}/Accounts/${encodeURIComponent(creds.sid ?? "")}/${path}`, {
      method,
      headers: { authorization: `Basic ${btoa(`${creds.sid}:${creds.token}`)}`, ...(form ? { "content-type": "application/x-www-form-urlencoded" } : {}) },
      ...(form ? { body: new URLSearchParams(form).toString() } : {}),
    });
  return {
    buttons: false,
    buttonBytes: 0,
    async connect(fields, hook) {
      const creds = { sid: fields.sid!, token: fields.token!, number: fields.number! };
      const found = await api(creds, "GET", `IncomingPhoneNumbers.json?PhoneNumber=${encodeURIComponent(creds.number)}`);
      const number = asRecord((found.incoming_phone_numbers as unknown[] | undefined)?.[0]);
      const pn = asText(number?.sid);
      if (!pn) throw new ChannelError("That number is not on this Twilio account");
      if (asRecord(number?.capabilities)?.sms === false) throw new ChannelError("That number cannot text");
      await api(creds, "POST", `IncomingPhoneNumbers/${encodeURIComponent(pn)}.json`, { SmsUrl: hook, SmsMethod: "POST" });
      return { bot: creds.number, creds: { ...creds, pn, hook }, shown: { number: creds.number } };
    },
    async remove(creds) {
      if (creds.pn) await api(creds, "POST", `IncomingPhoneNumbers/${encodeURIComponent(creds.pn)}.json`, { SmsUrl: "" });
    },
    async receive(hooked, creds) {
      if (!creds?.token || !creds.hook) return null;
      const form = new URLSearchParams(hooked.body);
      // The address is the one Twilio was given, not the one this call seems to have come to.
      if (!(await sameSig(hooked.headers["x-twilio-signature"], await twilioSignature(creds.token, creds.hook, form)))) return null;
      if (form.get("AccountSid") !== creds.sid || form.get("To") !== creds.number) return { events: [], answer: QUIET };
      const event = parseSms(form);
      return { events: event ? [event] : [], answer: QUIET };
    },
    async send(creds, to, text) {
      for (const part of splitText(text, MAX_TEXT)) await api(creds, "POST", "Messages.json", { To: to.chat, From: creds.number ?? "", Body: part });
    },
    link: (_bot, shown, code) => (shown.number ? `sms:${shown.number}?&body=${code}` : null),
  };
}
