// Google Chat, as a Chat app with an HTTP address (developers.google.com/workspace/chat, checked 2026-11-26). Google
// calls the worker with each event, carrying a token it signed for this address. Replies go through the Chat API as
// the app, with a token made from a service account's key. Both shapes of event are read: a Chat app built the
// classic way, and one built as a Workspace add-on, which is what a new app is unless the owner unticks it.
import { asRecord, asText, call, ChannelError, parseJson, splitText, type Adapter, type Button, type Creds, type Incoming, type Ref } from "./adapter.ts";
import { signJwt, verifyJwt } from "./sign.ts";

const KEYS = "https://www.googleapis.com/oauth2/v3/certs";
const ISSUERS = ["https://accounts.google.com", "accounts.google.com"];
const CALLERS = /^(chat@system\.gserviceaccount\.com|service-\d+@gcp-sa-gsuiteaddons\.iam\.gserviceaccount\.com)$/;
const TOKEN_URL = "https://oauth2.googleapis.com/token";
const API = "https://chat.googleapis.com/v1";
/** Google's limit is 32,000 bytes for a whole message. */
export const MAX_TEXT = 7000;
const TOKEN_MS = 45 * 60_000;
const SPACE = /^spaces\/[\w-]+$/;
const MESSAGE = /^spaces\/[\w-]+\/messages\/[\w.-]+$/;

type Parts = { user: Record<string, unknown> | null; space: Record<string, unknown> | null; message: Record<string, unknown> | null; data: string | null; pressed: boolean; addon: boolean; at: string };

function partsOf(e: Record<string, unknown>): Parts {
  const chat = asRecord(e.chat);
  if (chat) {
    const said = asRecord(chat.messagePayload);
    const click = asRecord(chat.buttonClickedPayload);
    const from = said ?? click;
    return { user: asRecord(chat.user), space: asRecord(from?.space), message: asRecord(from?.message), data: asText(asRecord(asRecord(e.commonEventObject)?.parameters)?.d), pressed: !!click, addon: true, at: asText(chat.eventTime) ?? "" };
  }
  return { user: asRecord(e.user), space: asRecord(e.space), message: asRecord(e.message), data: asText(asRecord(asRecord(e.common)?.parameters)?.d), pressed: e.type === "CARD_CLICKED", addon: false, at: asText(e.eventTime) ?? "" };
}

/** What an event means. Only a direct message with one person reaches Egg. */
export function parseGoogleChat(body: string): Incoming[] {
  const e = parseJson(body);
  if (!e) return [];
  const p = partsOf(e);
  const chat = asText(p.user?.name);
  const space = asText(p.space?.name);
  const name = asText(p.message?.name);
  const direct = p.space?.spaceType === "DIRECT_MESSAGE" || p.space?.type === "DM";
  if (!chat || !space || !SPACE.test(space) || !name || !direct || p.user?.type === "BOT") return [];
  const ref: Ref = { space, ...(p.addon ? { addon: "1" } : {}) };
  if (p.pressed) return p.data ? [{ kind: "button", id: `${name}:${p.at}`, chat, data: p.data, ref, press: MESSAGE.test(name) ? { message: name } : {} }] : [];
  if (!p.addon && e.type !== "MESSAGE") return [];
  const text = (asText(p.message?.argumentText) ?? asText(p.message?.text))?.trim();
  return [text ? { kind: "text", id: name, chat, ...(Number.isFinite(Date.parse(p.at))?{at:p.at}:{}), text: text.slice(0, 8000), ref } : { kind: "other", id: name, chat }];
}

/** An add-on's button names the address to call. A classic app's names a function, which Egg does not use. */
const cards = (text: string, buttons: Button[], fn: string): unknown[] => [{
  cardId: "egg",
  card: { sections: [{ widgets: [{ textParagraph: { text } }, { buttonList: { buttons: buttons.map((b) => ({ text: b.text, onClick: { action: { function: fn, parameters: [{ key: "d", value: b.data }] } } })) } }] }] },
}];

/** The two things used from a service account's key file. */
export function readKey(json: string): { email: string; key: string } | null {
  const k = parseJson(json);
  const email = asText(k?.client_email);
  const key = asText(k?.private_key);
  return k?.type === "service_account" && email && key?.includes("PRIVATE KEY") ? { email, key } : null;
}

export function googleChat(fetcher: typeof fetch = fetch, now: () => number = Date.now): Adapter {
  const tokens = new Map<string, { token: string; at: number }>();
  const token = async (creds: Creds): Promise<string> => {
    const held = tokens.get(creds.email ?? "");
    if (held && now() - held.at < TOKEN_MS) return held.token;
    const iat = Math.floor(now() / 1000);
    const assertion = await signJwt(creds.key ?? "", { iss: creds.email, scope: "https://www.googleapis.com/auth/chat.bot", aud: TOKEN_URL, iat, exp: iat + 3600 }).catch(() => { throw new ChannelError("Google Chat: that key cannot sign"); });
    const body = new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion });
    const made = await call(fetcher, "Google Chat", TOKEN_URL, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: body.toString() });
    const value = asText(made.access_token);
    if (!value) throw new ChannelError("Google Chat: no token");
    tokens.set(creds.email ?? "", { token: value, at: now() });
    return value;
  };
  const api = async (creds: Creds, method: string, path: string, body: unknown): Promise<void> => {
    await call(fetcher, "Google Chat", `${API}/${path}`, { method, headers: { authorization: `Bearer ${await token(creds)}`, "content-type": "application/json" }, body: JSON.stringify(body) });
  };
  const space = (ref: Ref): string => {
    if (!ref.space || !SPACE.test(ref.space)) throw new ChannelError("Google Chat: say something to the app first");
    return ref.space;
  };
  return {
    buttons: true,
    buttonBytes: 2000,
    async connect(fields, hook) {
      const key = readKey(fields.key ?? "");
      if (!key) throw new ChannelError("That is not a service account key");
      const creds = { ...key, hook };
      await token(creds);
      return { bot: key.email.split("@")[1]?.split(".")[0] ?? "Google Chat", creds };
    },
    async receive(hooked, creds) {
      const bearer = /^Bearer (.+)$/.exec(hooked.headers.authorization ?? "")?.[1];
      if (!creds?.hook || !bearer) return null;
      const claims = await verifyJwt(bearer, { jwks: KEYS, issuers: ISSUERS, audience: creds.hook }, fetcher, now());
      if (!claims || typeof claims.email !== "string" || !CALLERS.test(claims.email) || claims.email_verified === false) return null;
      return { events: parseGoogleChat(hooked.body), answer: { status: 200, body: "{}", type: "application/json" } };
    },
    async send(creds, to, text, buttons = []) {
      const parts = splitText(text, MAX_TEXT);
      for (const [i, part] of parts.entries()) {
        const last = i === parts.length - 1 && buttons.length > 0;
        await api(creds, "POST", `${space(to.ref)}/messages`, last ? { cardsV2: cards(part, buttons, to.ref.addon ? creds.hook! : "egg") } : { text: part });
      }
    },
    async settle(creds, to, press, text) {
      if (press.message && MESSAGE.test(press.message)) await api(creds, "PATCH", `${press.message}?updateMask=text,cardsV2`, { text, cardsV2: [] });
      else await api(creds, "POST", `${space(to.ref)}/messages`, { text });
    },
  };
}
