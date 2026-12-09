// The chat channels the owner can talk to a hatchling through, and what each asks the owner for.
// Shared by the worker, which checks what was typed, and the app, which draws the form. Design: plan/23-channels.md.
import { z } from "zod";

export const CHANNELS = ["telegram", "email", "slack", "teams", "google-chat", "line", "sms", "call"] as const;
export type ChannelName = (typeof CHANNELS)[number];

export type ChannelField = { key: string; label: string; pattern: RegExp; secret?: boolean; long?: boolean };
export type ChannelInfo = {
  name: string;
  /** How the room shows it on a booth's sign: an icon from the room's set, and a colour near the platform's own. No logos. */
  icon: "mail" | "phone" | "message-circle";
  tint: string;
  fields: ChannelField[];
  /** True when the owner gives the platform the worker's address themselves. Otherwise the worker sets it. */
  hook: boolean;
  /** Where the owner gets what the form asks for. */
  setup: string;
};

const GUID = /^[0-9a-f]{8}-([0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

export const CHANNEL_INFO: Record<ChannelName, ChannelInfo> = {
  telegram: { name: "Telegram", icon: "message-circle", tint: "#2aabee", hook: false, setup: "https://t.me/BotFather", fields: [{ key: "token", label: "Bot token", pattern: /^\d{5,16}:[\w-]{30,80}$/, secret: true }] },
  email: { name: "Email", icon: "mail", tint: "#f7b52c", hook: false, setup: "https://dash.cloudflare.com/?to=/:account/:zone/email/routing/routes", fields: [{ key: "address", label: "Its address", pattern: /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/ }] },
  slack: {
    name: "Slack", icon: "message-circle", tint: "#8c3c8c", hook: true, setup: "https://api.slack.com/apps",
    fields: [{ key: "token", label: "Bot token", pattern: /^xoxb-[A-Za-z0-9-]{20,}$/, secret: true }, { key: "secret", label: "Signing secret", pattern: /^[A-Za-z0-9]{20,64}$/, secret: true }],
  },
  teams: {
    name: "Teams", icon: "message-circle", tint: "#5b5fc7", hook: true, setup: "https://dev.teams.microsoft.com/tools/bots",
    fields: [{ key: "app", label: "App ID", pattern: GUID }, { key: "tenant", label: "Tenant ID", pattern: GUID }, { key: "secret", label: "Client secret", pattern: /^\S{8,200}$/, secret: true }],
  },
  "google-chat": { name: "Google Chat", icon: "message-circle", tint: "#1e8e3e", hook: true, setup: "https://console.cloud.google.com/apis/api/chat.googleapis.com/hangouts-chat", fields: [{ key: "key", label: "Service account key", pattern: /"private_key"\s*:/, secret: true, long: true }] },
  line: {
    name: "LINE", icon: "message-circle", tint: "#06c755", hook: false, setup: "https://developers.line.biz/console/",
    fields: [{ key: "id", label: "Channel ID", pattern: /^\d{8,12}$/ }, { key: "secret", label: "Channel secret", pattern: /^[a-f0-9]{32}$/i, secret: true }],
  },
  sms: {
    name: "SMS", icon: "phone", tint: "#14b8b0", hook: false, setup: "https://console.twilio.com/",
    fields: [{ key: "sid", label: "Account SID", pattern: /^AC[0-9a-f]{32}$/i }, { key: "token", label: "Auth token", pattern: /^\S{16,64}$/, secret: true }, { key: "number", label: "Twilio number", pattern: /^\+[1-9]\d{6,14}$/ }],
  },
  // A real phone call, through Telnyx and GPT-Live: plan/40-calls.md. The OpenAI key is the one already in Settings.
  call: {
    name: "Phone call", icon: "phone", tint: "#ff5a36", hook: true, setup: "https://portal.telnyx.com/#/api-keys",
    fields: [
      { key: "project", label: "OpenAI project ID", pattern: /^proj_[A-Za-z0-9_-]{6,64}$/ },
      { key: "secret", label: "OpenAI webhook secret", pattern: /^whsec_[A-Za-z0-9+/=_-]{16,200}$/, secret: true },
      { key: "telnyx", label: "Telnyx API key", pattern: /^KEY[A-Za-z0-9_-]{16,200}$/, secret: true },
      { key: "number", label: "Telnyx number", pattern: /^\+[1-9]\d{6,14}$/ },
    ],
  },
};

export const ChannelPut = z.strictObject({ fields: z.record(z.string().max(20), z.string().max(8000)) });
/** `reply` when it answers the owner's message: it goes back as a voice note when they sent one. */
export const ChannelSay = z.strictObject({ text: z.string().min(1).max(12_000), request: z.string().max(160).optional(), reply: z.boolean().optional() });
/** Something Egg on the Mac asks the owner in their chat. `title` names it again when it is answered. A reply is an option's number. `link` when it is better looked at in Opal: the card then offers a private link to it. */
export const ChannelAsk = z.strictObject({ id: z.string().min(1).max(80).regex(/^[\w.:-]+$/), title: z.string().min(1).max(120), text: z.string().min(1).max(1200), options: z.array(z.string().min(1).max(24)).min(1).max(9), link: z.literal(true).optional(), /** The Mac that asks: its answer goes back to it alone. */ mac: z.string().regex(/^[0-9a-f-]{36}$/).optional() });
export type ChannelAsk = z.infer<typeof ChannelAsk>;
/** The owner's answer: which option, counted from 0, and what they added after the number. */
export type ChannelAnswer = { id: string; option: number; remark: string };
/** A phone call is rung, not written to, so it is never the main channel. */
export const canBeMain = (channel: ChannelName): boolean => channel !== "call";

/** What is wrong with what the owner typed, in a few words, or null. Fields the channel does not have are dropped. */
export function channelFieldsError(channel: ChannelName, fields: Record<string, string>): string | null {
  for (const key of Object.keys(fields)) if (!CHANNEL_INFO[channel].fields.some((f) => f.key === key)) delete fields[key];
  for (const field of CHANNEL_INFO[channel].fields) {
    const value = (fields[field.key] ?? "").trim();
    if (!value) return `${field.label} is missing`;
    if (!field.pattern.test(value)) return `${field.label} does not look right`;
    // The secret has an ID beside it in the portal, which is the easy one to copy by mistake.
    if (channel === "teams" && field.key === "secret" && GUID.test(value)) return "That is the secret's ID. Paste its value";
    fields[field.key] = value;
  }
  return null;
}

/** `link` opens the chat on the platform while a code is live, when the platform has such a link. */
export type ChannelState = { channel: ChannelName; bot: string | null; paired: boolean; code: string | null; codeExpiresAt: string | null; link: string | null };
/** `main` is where approval cards go: the one the owner picked, else the first they paired. null with none paired. */
export type ChannelsState = { channels: ChannelState[]; main: ChannelName | null };
/** `spoken` when the message was a voice note: `text` is what was heard, and the reply is said. */
export type ChannelTaken = { ok: true; text: string; spoken?: boolean } | { ok: false };
