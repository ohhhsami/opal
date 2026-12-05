// Slack, through its Events API over HTTP (docs.slack.dev, checked 2026-11-26). Slack calls the worker for each
// direct message and each pressed button, signed with the app's signing secret. Replies are plain Web API calls.
import { asRecord, asText, ChannelError, OK, parseJson, pictureAt, splitText, type Adapter, type Button, type Incoming, type Received } from "./adapter.ts";
import { hex, hmac, sameSig } from "./sign.ts";

const API = "https://slack.com/api";
/** Slack may split a text past about 4000 characters itself. */
export const MAX_TEXT = 3500;
const SKEW_S = 300;

/** What a signed call means. Only a person's direct message, a file in one, or a pressed button reaches Egg. */
export function parseSlack(body: string, type: string): Incoming[] {
  if (type.includes("application/x-www-form-urlencoded")) {
    const p = parseJson(new URLSearchParams(body).get("payload") ?? "");
    const action = asRecord((p?.actions as unknown[] | undefined)?.[0]);
    const user = asText(asRecord(p?.user)?.id);
    const data = asText(action?.value);
    if (p?.type !== "block_actions" || !user || !data) return [];
    const url = asText(p.response_url);
    return [{ kind: "button", id: `press:${asText(action?.action_ts) ?? asText(p.trigger_id) ?? data}`, chat: user, data, press: url ? { url } : {} }];
  }
  const p = parseJson(body);
  const e = asRecord(p?.event);
  const id = asText(p?.event_id);
  if (p?.type !== "event_callback" || !e || !id || e.type !== "message" || e.channel_type !== "im") return [];
  const user = asText(e.user);
  // The bot's own messages come back as events too.
  if (!user || e.bot_id || e.bot_profile) return [];
  if (e.subtype === "file_share") return [{ kind: "other", id, chat: user }];
  if (e.subtype) return [];
  const text = asText(e.text)?.trim();
  const channel = asText(e.channel);
  const thread = asText(e.thread_ts);
  const ref = channel ? { channel, ...(thread ? { thread } : {}) } : undefined;
  const ms=Number(e.ts)*1000;
  return text ? [{ kind: "text", id, chat: user,...(Number.isFinite(new Date(ms).getTime())?{at:new Date(ms).toISOString()}:{}), ...(ref ? {ref} : {}), text: text.slice(0, 8000) }] : [{ kind: "other", id, chat: user }];
}

const blocks = (text: string, buttons: Button[]): unknown[] => [
  { type: "section", text: { type: "plain_text", text: text.slice(0, 3000) } },
  { type: "actions", elements: buttons.map((b, i) => ({ type: "button", action_id: `egg_${i}`, value: b.data, text: { type: "plain_text", text: b.text } })) },
];

export function slack(fetcher: typeof fetch = fetch, now: () => number = Date.now): Adapter {
  /** Slack answers 200 with ok false when it refuses, so the body is what counts. */
  const api = async (token: string | undefined, method: string, body: Record<string, unknown> = {}): Promise<Record<string, unknown>> => {
    const response = await fetcher(`${API}/${method}`, { method: "POST", headers: { authorization: `Bearer ${token ?? ""}`, "content-type": "application/json; charset=utf-8" }, body: JSON.stringify(body) });
    const data = parseJson(await response.text().catch(() => "")) ?? {};
    if (!data.ok) throw new ChannelError(`Slack: ${asText(data.error) ?? response.status}`.slice(0, 200));
    return data;
  };
  return {
    buttons: true,
    buttonBytes: 2000,
    async connect(fields) {
      const me = await api(fields.token, "auth.test");
      const team = asText(me.team_id) ?? "";
      const user = asText(me.user_id) ?? "";
      return { bot: asText(me.team) ?? "Slack", creds: { token: fields.token!, secret: fields.secret! }, shown: { team, user } };
    },
    async receive(hooked, creds): Promise<Received | null> {
      const type = hooked.headers["content-type"] ?? "";
      // Slack checks the address when the owner saves it, which is before Egg has the signing secret. The answer
      // is the caller's own word back, so it gives nothing away.
      const first = type.includes("json") ? parseJson(hooked.body) : null;
      if (first?.type === "url_verification") return { events: [], answer: { status: 200, body: asText(first.challenge) ?? "", type: "text/plain" } };
      const stamp = hooked.headers["x-slack-request-timestamp"] ?? "";
      if (!creds?.secret || !/^\d+$/.test(stamp) || Math.abs(now() / 1000 - Number(stamp)) > SKEW_S) return null;
      const expected = `v0=${hex(await hmac("SHA-256", creds.secret, `v0:${stamp}:${hooked.body}`))}`;
      if (!(await sameSig(hooked.headers["x-slack-signature"], expected))) return null;
      return { events: parseSlack(hooked.body, type), answer: OK };
    },
    async send(creds, to, text, buttons = []) {
      const parts = splitText(text, MAX_TEXT);
      for (const [i, part] of parts.entries()) {
        const last = i === parts.length - 1 && buttons.length > 0;
        await api(creds.token, "chat.postMessage", { channel: to.ref.channel || to.chat, ...(to.ref.thread ? {thread_ts: to.ref.thread} : {}), text: part, ...(last ? { blocks: blocks(part, buttons) } : {}) });
      }
    },
    async settle(creds, to, press, text) {
      // The address to answer a press at comes in the signed call, and is only ever Slack's own.
      if (!press.url?.startsWith("https://hooks.slack.com/")) return void (await api(creds.token, "chat.postMessage", { channel: to.chat, text }));
      await fetcher(press.url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ replace_original: true, text }) });
    },
    link: (_bot, shown) => (shown.team && shown.user ? `slack://user?team=${shown.team}&id=${shown.user}` : null),
    // Needs users:read. An app made before Egg asked for it has none, and gets no picture.
    async picture(creds, chat) {
      const got = await fetcher(`${API}/users.info?user=${encodeURIComponent(chat)}`, { headers: { authorization: `Bearer ${creds.token ?? ""}` } }).then((r) => r.text()).catch(() => "");
      const url = asText(asRecord(asRecord(parseJson(got)?.user)?.profile)?.image_72);
      return url ? pictureAt(fetcher, url) : null;
    },
  };
}
