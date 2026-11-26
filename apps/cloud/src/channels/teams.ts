// Microsoft Teams, through the bot connector's plain HTTPS protocol (learn.microsoft.com, checked 2026-11-26). Teams
// calls the worker with each activity, carrying a token signed by Microsoft. Replies go to the service address the
// activity named, with a token made from the app's id and secret. No SDK.
import { asRecord, asText, call, ChannelError, parseJson, splitText, type Adapter, type Answer, type Button, type Creds, type Incoming, type Ref } from "./adapter.ts";
import { verifyJwt } from "./sign.ts";

const KEYS = "https://login.botframework.com/v1/.well-known/keys";
const ISSUER = "https://api.botframework.com";
const SCOPE = "https://api.botframework.com/.default";
/** Teams limits a message by size, near 100 KB. This stays far under it. */
export const MAX_TEXT = 12_000;
const TOKEN_MS = 45 * 60_000;
/** What Teams must be told at once when a button on a card is pressed. */
const PRESSED: Answer = { status: 200, type: "application/json", body: JSON.stringify({ statusCode: 200, type: "application/vnd.microsoft.activity.message", value: "Sent" }) };

/** What an activity means. Only a personal chat reaches Egg: a team or a group chat has no chat here. */
export function parseTeams(body: string): { event: Incoming | null; serviceUrl: string | null; press: boolean } {
  const a = parseJson(body);
  const conversation = asRecord(a?.conversation);
  const from = asRecord(a?.from);
  const serviceUrl = asText(a?.serviceUrl);
  const conv = asText(conversation?.id);
  const chat = asText(from?.aadObjectId) ?? asText(from?.id);
  const press = a?.type === "invoke" && a.name === "adaptiveCard/action";
  if (!a || !serviceUrl || !conv || !chat || conversation?.conversationType !== "personal") return { event: null, serviceUrl, press };
  const ref: Ref = { url: serviceUrl, conv };
  const id = `${conv}:${asText(a.id) ?? ""}`;
  if (press) {
    const data = asText(asRecord(asRecord(asRecord(a.value)?.action)?.data)?.d);
    const card = asText(a.replyToId);
    return { event: data ? { kind: "button", id, chat, data, ref, press: card ? { card } : {} } : null, serviceUrl, press };
  }
  if (a.type !== "message") return { event: null, serviceUrl, press };
  const text = asText(a.text)?.trim();
  return { event: text ? { kind: "text", id, chat, text: text.slice(0, 8000), ref } : { kind: "other", id, chat }, serviceUrl, press };
}

const card = (text: string, buttons: Button[]): unknown => ({
  contentType: "application/vnd.microsoft.card.adaptive",
  content: {
    type: "AdaptiveCard", version: "1.5", body: [{ type: "TextBlock", text, wrap: true }],
    actions: buttons.map((b) => ({ type: "Action.Execute", title: b.text, verb: "egg", data: { d: b.data } })),
  },
});

export function teams(fetcher: typeof fetch = fetch, now: () => number = Date.now): Adapter {
  const tokens = new Map<string, { token: string; at: number }>();
  const token = async (creds: Creds): Promise<string> => {
    const held = tokens.get(creds.app ?? "");
    if (held && now() - held.at < TOKEN_MS) return held.token;
    const body = new URLSearchParams({ grant_type: "client_credentials", client_id: creds.app ?? "", client_secret: creds.secret ?? "", scope: SCOPE });
    const made = await call(fetcher, "Teams", `https://login.microsoftonline.com/${encodeURIComponent(creds.tenant ?? "")}/oauth2/v2.0/token`, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: body.toString() });
    const value = asText(made.access_token);
    if (!value) throw new ChannelError("Teams: no token");
    tokens.set(creds.app ?? "", { token: value, at: now() });
    return value;
  };
  /** The service address came in a call Microsoft signed, and the token's own claim named it. */
  const activities = (ref: Ref, id = ""): string => {
    if (!ref.url?.startsWith("https://") || !ref.conv) throw new ChannelError("Teams: say something to the bot first");
    return `${ref.url.replace(/\/$/, "")}/v3/conversations/${encodeURIComponent(ref.conv)}/activities${id ? `/${encodeURIComponent(id)}` : ""}`;
  };
  const post = async (creds: Creds, method: string, url: string, activity: unknown): Promise<void> => {
    await call(fetcher, "Teams", url, { method, headers: { authorization: `Bearer ${await token(creds)}`, "content-type": "application/json" }, body: JSON.stringify(activity) });
  };
  return {
    buttons: true,
    buttonBytes: 2000,
    async connect(fields) {
      const creds = { app: fields.app!.toLowerCase(), tenant: fields.tenant!.toLowerCase(), secret: fields.secret! };
      // A token is the proof that the three belong together.
      await token(creds);
      return { bot: "Teams", creds, shown: { app: creds.app } };
    },
    async receive(hooked, creds) {
      const bearer = /^Bearer (.+)$/.exec(hooked.headers.authorization ?? "")?.[1];
      if (!creds?.app || !bearer) return null;
      const claims = await verifyJwt(bearer, { jwks: KEYS, issuers: [ISSUER], audience: creds.app }, fetcher, now());
      if (!claims) return null;
      const got = parseTeams(hooked.body);
      if (!got.serviceUrl || claims.serviceurl !== got.serviceUrl) return claims.serviceurl === undefined && got.serviceUrl ? null : { events: [] };
      return { events: got.event ? [got.event] : [], ...(got.press ? { answer: PRESSED } : {}) };
    },
    async send(creds, to, text, buttons = []) {
      const parts = splitText(text, MAX_TEXT);
      for (const [i, part] of parts.entries()) {
        const last = i === parts.length - 1 && buttons.length > 0;
        await post(creds, "POST", activities(to.ref), last ? { type: "message", attachments: [card(part, buttons)] } : { type: "message", textFormat: "plain", text: part });
      }
    },
    async typing(creds, to) {
      await post(creds, "POST", activities(to.ref), { type: "typing" });
    },
    async settle(creds, to, press, text) {
      if (press.card) await post(creds, "PUT", activities(to.ref, press.card), { type: "message", textFormat: "plain", text });
      else await post(creds, "POST", activities(to.ref), { type: "message", textFormat: "plain", text });
    },
    link: (_bot, shown, code) => (shown.app ? `https://teams.microsoft.com/l/chat/0/0?users=28:${shown.app}&message=${code}` : null),
  };
}
