// A Hub's worth of phone calls for tests: the real Phone, People, call adapter and Calls, over a stand-in Telnyx
// and OpenAI (every HTTPS call is listed) and a stand-in sideband socket that a test speaks through.
import { createHmac } from "node:crypto";
import type { Nudge } from "@egg/schema";
import type { Adapter } from "../src/channels/adapter.ts";
import { callAdapter } from "../src/channels/call.ts";
import { Calls, type SocketLike } from "../src/channels/call-live.ts";
import { Phone, type Decided } from "../src/channels/phone.ts";
import { migrateChannels } from "../src/store/channels.ts";
import { memoryDb } from "./db.ts";

export const SECRET = `whsec_${Buffer.from("a secret only OpenAI and Egg hold").toString("base64")}`;
export const FIELDS = { project: "proj_abc123XYZ", secret: SECRET, telnyx: "KEY0123456789ABCDEFabcdef_test", number: "+6531234567" };
export const OWNER = "+6591112222";
export const HOOK = "https://egg.example.workers.dev/channel/call";

/** A webhook as OpenAI sends one: Standard Webhooks headers over the exact body. */
export function signed(body: unknown, o: { id?: string; at?: number; secret?: string } = {}) {
  const text = JSON.stringify(body);
  const id = o.id ?? `wh_${Math.random().toString(36).slice(2)}`;
  const stamp = String(Math.floor((o.at ?? Date.parse("2026-12-03T10:00:00Z")) / 1000));
  const key = Buffer.from((o.secret ?? SECRET).replace(/^whsec_/, ""), "base64");
  const sig = createHmac("sha256", key).update(`${id}.${stamp}.${text}`).digest("base64");
  return { url: HOOK, headers: { "webhook-id": id, "webhook-timestamp": stamp, "webhook-signature": `v1,${sig}` }, body: text };
}

export const ringing = (session: string, from: string | null) => ({
  object: "event", id: "evt_1", type: "live.transport.incoming", created_at: 1,
  data: { type: "sip", session_id: session, sip_headers: [...(from ? [{ name: "From", value: `"Theo" <sip:${from}@sip.telnyx.com>;tag=1` }] : []), { name: "To", value: "sip:proj_abc123XYZ@sip.api.openai.com" }] },
});

export type FakeSocket = SocketLike & { sent: any[]; closed: boolean; emit(event: Record<string, unknown>): void; drop(): void };

export function callWorld(options: { key?: string | null; listeners?: number; decided?: Decided } = {}) {
  const sql = memoryDb();
  migrateChannels(sql);
  const state = { now: new Date("2026-12-03T10:00:00Z"), listeners: options.listeners ?? 0, key: options.key === undefined ? "sk-test" : options.key, fail: "" };
  const http: { method: string; url: string; body: any; auth: string }[] = [];
  let made = 0;
  const fetcher = (async (url: string, init: RequestInit = {}) => {
    const method = init.method ?? "GET";
    const body = init.body ? JSON.parse(String(init.body)) : null;
    http.push({ method, url, body, auth: String((init.headers as Record<string, string> | undefined)?.authorization ?? "") });
    if (state.fail && url.includes(state.fail)) return Response.json({ errors: [{ detail: "That did not work" }], error: { message: "That did not work" } }, { status: 422 });
    if (url.startsWith("https://api.telnyx.com/v2/phone_numbers?")) return Response.json({ data: [{ id: "pn_1", phone_number: FIELDS.number, country_iso_alpha2: "SG" }] });
    if (url.startsWith("https://api.telnyx.com/")) return Response.json({ data: { id: `${url.split("/v2/")[1]!.split("/")[0]}_${++made}` } });
    if (url === "https://api.openai.com/v1/live/sessions") return Response.json({ session: { id: `live_out${++made}` }, transport: { type: "sip" } });
    return new Response("", { status: 200 });
  }) as unknown as typeof fetch;

  const sockets = new Map<string, FakeSocket>();
  const socket = async (url: string, headers: Record<string, string>): Promise<SocketLike> => {
    if (!headers.authorization) throw new Error("no key");
    const listeners: Record<string, ((e: { data?: unknown }) => void)[]> = {};
    const s: FakeSocket = {
      sent: [], closed: false,
      send: (text) => void s.sent.push(JSON.parse(text)),
      close: () => { s.closed = true; },
      addEventListener: (type, fn) => void (listeners[type] ??= []).push(fn),
      emit: (event) => { for (const fn of listeners.message ?? []) fn({ data: JSON.stringify(event) }); },
      drop: () => { for (const fn of listeners.close ?? []) fn({}); },
    };
    sockets.set(decodeURIComponent(url.split("/sessions/")[1]!.split("/")[0]!), s);
    return s;
  };

  const work: Promise<void>[] = [];
  const nudges: Nudge[] = [];
  const alarms: number[] = [];
  const chats: string[] = [];
  const decisions: string[] = [];
  const texts: { to: string; text: string }[] = [];
  // A stand-in second channel, to see what is said to the owner elsewhere.
  const sms: Adapter = { buttons: false, buttonBytes: 0, connect: async (f) => ({ bot: f.number!, creds: { ...f }, shown: {} }), receive: async () => null, send: async (_c, to, words) => void texts.push({ to: to.chat, text: words }) };
  const calls: Calls = new Calls({
    sql, fetcher, socket,
    key: async () => state.key,
    model: () => "gpt-live-1",
    hatchling: async () => "Pip",
    creds: () => phone.creds("call"),
    said: (chat, text, id) => phone.event("call", { kind: "text", id, chat, text }),
    tell: (text) => phone.tell(text),
    nudge: () => void nudges.push({ type: "call" }),
    wakeAt: async (ms) => void alarms.push(ms),
    background: (w) => void work.push(w),
    sleep: async () => undefined,
    now: () => state.now,
  });
  const call = callAdapter(fetcher, () => state.now.getTime(), { key: async () => state.key, send: (creds, to, text) => calls.send(creds, to, text), random: (n) => new Uint8Array(n).fill(7) });
  const phone: Phone = new Phone({
    sql,
    seal: async (name, value) => ({ iv: name, ct: value }),
    open: async (name, sealed) => (sealed.iv === name ? sealed.ct : null),
    adapter: (channel) => (channel === "call" ? call : sms),
    listeners: () => state.listeners,
    nudge: (n) => void nudges.push(n),
    wakeAt: async (ms) => void alarms.push(ms),
    chat: async (hatchling, channel, words) => { chats.push(`${hatchling}/${channel}: ${words}`); return { ok: true }; },
    decide: async (hatchling, approval, decision) => { decisions.push(`${hatchling}/${approval}/${decision}`); return options.decided ?? { ok: true, action: "sign in to example.com" }; },
    ring: (c) => calls.incoming(c),
    now: () => state.now,
  });

  /** Lets everything a call set going finish. */
  const settle = async () => {
    for (let i = 0; i < 6; i++) {
      await Promise.all(work.splice(0));
      await new Promise((resolve) => setTimeout(resolve, 0));
    }
  };
  /** The webhook for a ringing number. False when the worker would answer 404. */
  const ring = async (session: string, from: string | null, o: { id?: string } = {}) => {
    const ok = (await phone.hook("call", signed(ringing(session, from), { ...o, at: state.now.getTime() }))) !== null;
    await settle();
    return ok;
  };
  const openai = (what: string) => http.filter((h) => h.url.startsWith("https://api.openai.com/") && h.url.endsWith(what));
  const spoken = (session: string) => (sockets.get(session)?.sent ?? []).filter((e) => e.type === "session.commentary.append").map((e) => e.content as string);
  /** A tool call from the helper, as the sideband carries it, and the end of its response. */
  const toolCall = async (session: string, name: string, args: unknown, n = 1) => {
    const s = sockets.get(session)!;
    s.emit({ type: "response.event", event_id: `ev_${session}_${n}a`, delegation_id: `d${n}`, event: { type: "response.output_item.done", item: { type: "function_call", call_id: `c${n}`, name, arguments: JSON.stringify(args) } } });
    s.emit({ type: "response.event", event_id: `ev_${session}_${n}b`, delegation_id: `d${n}`, event: { type: "response.completed", response: { id: `r${n}`, usage: { input_tokens: 100, output_tokens: 20, input_tokens_details: { cached_tokens: 40 } } } } });
    await settle();
    return JSON.parse(s.sent.find((e) => e.type === "response.item.create" && e.item.call_id === `c${n}`)?.item.output ?? "null");
  };
  /** Connects the channel and pairs the owner's number by keying the code on a first call. */
  const paired = async () => {
    await phone.connect("call", { ...FIELDS }, "https://egg.example.workers.dev");
    const code = phone.pair("call")!.code!;
    await ring("live_pair", OWNER);
    for (const digit of code) sockets.get("live_pair")!.emit({ type: "transport.dtmf.received", event_id: `dt_${Math.random()}`, event: digit });
    await settle();
    sockets.get("live_pair")!.emit({ type: "session.closed", event_id: "closed_pair", reason: "remote_hangup", usage: { seconds: 12 } });
    await settle();
    http.length = 0;
    nudges.length = 0;
  };
  return { sql, state, http, sockets, phone, calls, call, nudges, alarms, chats, decisions, texts, settle, ring, openai, spoken, toolCall, paired };
}
