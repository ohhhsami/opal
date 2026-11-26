// A Hub's worth of dependencies around one channel's adapter, with the platform replaced by a list of the calls made to it.
import type { ChannelName, Nudge } from "@egg/schema";
import type { Adapter, Hooked } from "../src/channels/adapter.ts";
import { Phone, type ChatBegun, type Decided } from "../src/channels/phone.ts";
import { migrateChannels } from "../src/store/channels.ts";
import { memoryDb } from "./db.ts";

export type Sent = { url: string; method: string; headers: Record<string, string>; body: string; json: any };
export const ORIGIN = "https://egg.example.workers.dev";
export const NOW = Date.parse("2026-11-26T10:00:00Z");

/** A stand-in for the platform. `answer` gives the body for a call; anything else is an empty ok. */
export function platform(answer: (url: string, sent: Sent) => unknown = () => ({})) {
  const sent: Sent[] = [];
  const fetcher = (async (url: string, init: RequestInit = {}) => {
    const body = typeof init.body === "string" ? init.body : "";
    let json: any = null;
    try { json = JSON.parse(body); } catch { /* A form. */ }
    const call = { url, method: init.method ?? "GET", headers: (init.headers ?? {}) as Record<string, string>, body, json };
    sent.push(call);
    return Response.json(answer(url, call) ?? {});
  }) as unknown as typeof fetch;
  return { sent, fetcher };
}

export function world(channel: ChannelName, adapter: Adapter, options: { chat?: ChatBegun; decided?: Decided } = {}) {
  const sql = memoryDb();
  migrateChannels(sql);
  const chats: string[] = [];
  const decisions: string[] = [];
  const nudges: Nudge[] = [];
  const phone = new Phone({
    sql,
    seal: async (name, value) => ({ iv: name, ct: value }),
    open: async (name, sealed) => (sealed.iv === name ? sealed.ct : null),
    adapter: () => adapter,
    listeners: () => 0,
    nudge: (n) => void nudges.push(n),
    wakeAt: async () => undefined,
    chat: async (hatchling, c, words) => { chats.push(`${hatchling}/${c}: ${words}`); return options.chat ?? { ok: true }; },
    decide: async (hatchling, approval, decision) => { decisions.push(`${hatchling}/${approval}/${decision}`); return options.decided ?? { ok: true, action: "sign in to example.com" }; },
    now: () => new Date(NOW),
  });
  const hookUrl = `${ORIGIN}/channel/${channel}`;
  const hook = (headers: Record<string, string>, body: string) => phone.hook(channel, { url: hookUrl, headers, body } satisfies Hooked);
  return { phone, sql, chats, decisions, hook, hookUrl };
}
