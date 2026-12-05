// People a hatchling may message besides the owner, and the messages waiting for the owner's yes.
// Shared by the worker, which keeps them, the daemon and the app. Design: plan/30-reaching-others.md.
import { z } from "zod";
import { CHANNELS, type ChannelName } from "./channels.ts";

export type ContactAddress = { label: string; pattern: RegExp; lower?: boolean };

/**
 * The channels whose bot may write to someone first, and what it needs to reach them. On every other channel,
 * and on these too when the owner likes, the person joins by an invite they open themselves.
 */
export const CONTACT_ADDRESS: Partial<Record<ChannelName, ContactAddress>> = {
  email: { label: "Email address", pattern: /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/, lower: true },
  sms: { label: "Phone number", pattern: /^\+[1-9]\d{6,14}$/ },
  slack: { label: "Member ID", pattern: /^[UW][A-Z0-9]{6,20}$/ },
  call: { label: "Phone number", pattern: /^\+[1-9]\d{6,14}$/ },
};

export const INVITE_MS = 7 * 24 * 3600_000;
/** Messages to other people a day, across every hatchling. Past it every message asks, Always or not. */
export const MESSAGES_PER_DAY = 20;
/** How long a message waits for the owner before it is dropped. */
export const MESSAGE_WAIT_MS = 24 * 3600_000;

export const ContactId = z.string().regex(/^ct_[A-Za-z0-9]{4,24}$/);
export const ContactPut = z.strictObject({
  name: z.string().trim().min(1).max(60),
  channel: z.enum(CHANNELS),
  address: z.string().trim().max(200).optional(),
  always: z.boolean().optional(),
});
export type ContactPut = z.infer<typeof ContactPut>;
/** The owner's own name, for the line that says whose assistant is writing. */
export const PeopleSet = z.strictObject({ owner: z.string().trim().max(60) });
/** A hatchling asks to message a contact, by name or id. `by` is its name, for the card. */
export const MessageAsk = z.strictObject({ replyTo: z.object({account:z.string().max(200),message:z.string().max(900)}).optional(), operation: z.string().regex(/^ms_[0-9a-f]{24,64}$/).optional(), hatchling: z.string().min(1).max(64), by: z.string().max(60).optional(), to: z.string().trim().min(1).max(60), text: z.string().trim().min(1).max(4000) });
export type MessageAsk = z.infer<typeof MessageAsk>;
export const MESSAGE_DECISIONS = ["send", "always", "deny"] as const;
export type MessageDecision = (typeof MESSAGE_DECISIONS)[number];
/** `text` is the owner's own change to the words before they go. */
export const MessageDecide = z.strictObject({ decision: z.enum(MESSAGE_DECISIONS), text: z.string().trim().min(1).max(4000).optional() });

export type ContactLine = { at: string; dir: "out" | "in"; text: string };
export type Contact = {
  id: string; name: string; channel: ChannelName;
  /** null until an invited person joins. */
  address: string | null;
  always: boolean;
  /** A live invite: its code, until when, and a link that opens the bot with the code in it where the platform has one. */
  invite: { code: string; expiresAt: string; link: string | null } | null;
  at: string;
  last: ContactLine | null;
  inboxAccount?:string|null;
  /** Their profile picture as a data URL, where the platform gives one. */
  picture: string | null;
};
export type OutMessage = {
  id: string; contact: string; name: string; channel: ChannelName; hatchling: string; text: string; at: string; expiresAt: string;
  status: "waiting" | "sent" | "denied" | "expired" | "failed" | "unknown";
  note: string | null;
  /** When it was sent, refused or failed. */
  doneAt: string | null;
};
export type MessageAsked = { ok: true; id: string; status: OutMessage["status"]; note?: string } | { ok: false; error: string };
/** `recent` is what was sent in the last minute. */
export type People = { partialHistory?:boolean; owner: string; contacts: Contact[]; waiting: OutMessage[]; recent: OutMessage[]; sentToday: number };

/**
 * Someone writing through a channel, as the room shows it: a hatchling in a phone booth, the channel's icon and the
 * person's face above it, and the latest line in a bubble beside it. `in` is the person writing to the hatchling.
 */
export type ChannelCall = { id: string; hatchling: string; channel: ChannelName; name: string; picture: string | null; dir: "in" | "out"; text: string; at: string };

/** The address as kept, or what is wrong with it in a few words. Invite-only channels take none. */
export function contactAddress(channel: ChannelName, address: string | undefined): { ok: true; address: string | null } | { ok: false; error: string } {
  const rule = CONTACT_ADDRESS[channel];
  const given = (address ?? "").trim();
  if (!given) return { ok: true, address: null };
  if (!rule) return { ok: false, error: "This channel joins by invite" };
  if (!rule.pattern.test(given)) return { ok: false, error: `${rule.label} does not look right` };
  return { ok: true, address: rule.lower ? given.toLowerCase() : given };
}

export type Correspondence = { conversation?:string; seq:number; contact:string; channel:string; account:string; address:string; message:string;
  at:string; text:string; direction:"in"|"out"; senderType:"contact"|"owner" };
