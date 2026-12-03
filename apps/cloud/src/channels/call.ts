// A real phone call, through Telnyx and OpenAI's GPT-Live (developers.openai.com/api/docs/guides/voice-sip, checked
// 2026-12-03). The call's audio goes from Telnyx straight to OpenAI by SIP. OpenAI calls the worker when the number
// rings, signed as Standard Webhooks. This file is the channel's shape; the calls themselves are call-live.ts.
// Design: plan/40-calls.md.
import { asRecord, asText, ChannelError, parseJson, type Adapter, type Creds, type To } from "./adapter.ts";
import { standardWebhook } from "./sign.ts";
import { telnyx, type TelnyxMade } from "./telnyx.ts";

/** What the adapter needs from the Hub: the OpenAI key already in Settings, and the calls that are live. */
export type CallDeps = {
  key(): Promise<string | null>;
  /** Says it on the live call, keeps it for the owner's next call, or rings a contact with it. */
  send(creds: Creds, to: To, text: string): Promise<void>;
  random?: (n: number) => Uint8Array;
};

/** The caller's number out of the SIP headers OpenAI passes on, as +digits. null when there is none to trust as a number. */
export function callerOf(headers: unknown): string | null {
  const from = (Array.isArray(headers) ? headers : []).map(asRecord).find((h) => asText(h?.name)?.toLowerCase() === "from");
  const digits = /(?:sips?|tel):\+?(\d{7,15})(?=[@;>]|$)/i.exec(asText(from?.value) ?? "")?.[1];
  return digits ? `+${digits}` : null;
}

const NOT_SET_UP: CallDeps = { key: async () => null, send: async () => { throw new ChannelError("Calls are not set up"); } };

export function callAdapter(fetcher: typeof fetch = fetch, now: () => number = Date.now, deps: CallDeps = NOT_SET_UP): Adapter {
  const tel = telnyx(fetcher, deps.random);
  return {
    buttons: false,
    buttonBytes: 0,
    spoken: true,
    code: "digits",
    async connect(fields, hook) {
      if (!(await deps.key())) throw new ChannelError("Add an OpenAI key in Settings first");
      const typed = { project: fields.project!, secret: fields.secret!, telnyx: fields.telnyx!, number: fields.number! };
      const made: TelnyxMade = await tel.up(typed.telnyx, typed.number, typed.project);
      return { bot: typed.number, creds: { ...typed, ...made, hook }, shown: { number: typed.number } };
    },
    async remove(creds) {
      if (creds.telnyx) await tel.down(creds.telnyx, creds);
    },
    async receive(hooked, creds) {
      if (!creds?.secret || !(await standardWebhook(creds.secret, hooked.headers, hooked.body, now()))) return null;
      const body = parseJson(hooked.body);
      const data = asRecord(body?.data);
      const session = asText(data?.session_id);
      // Other events of the project come to the same address. They are answered and left alone.
      if (body?.type !== "live.transport.incoming" || data?.type !== "sip" || !session) return { events: [] };
      return { events: [{ kind: "call", id: hooked.headers["webhook-id"]!, chat: callerOf(data.sip_headers), session }] };
    },
    send: (creds, to, text) => deps.send(creds, to, text),
    link: (_bot, shown) => (shown.number ? `tel:${shown.number}` : null),
  };
}
