// A card in the owner's chat: a question with numbered options. The number is on a button where the platform has
// buttons, and in the text where it has none. Either way the owner may type the number, and add a remark after it.
// Design: plan/23-channels.md, "Approvals and questions in the chat".
import { approvalAnswers, TAKE_OVER, type ApprovalAnswer } from "@egg/schema";
import type { Asked } from "../store/channels.ts";
import type { Adapter, Button } from "./adapter.ts";

/** One answer on a card. `data` is what a pressed button carries back. */
export type Option = { text: string; data: string };
export type Reply = { option: number; remark: string };

/** How a card is sent on this platform: its words, and its buttons when they fit. */
export function cardFor(adapter: Adapter, text: string, options: Option[], spoken: string): { text: string; buttons: Button[] } {
  // On a call the answer is said. The voice passes it on as a number.
  if (adapter.spoken) return { text: `${text}\n${spoken}`, buttons: [] };
  const fits = adapter.buttons && options.every((o) => new TextEncoder().encode(o.data).length <= adapter.buttonBytes);
  if (fits) return { text, buttons: options.map((o, i) => ({ text: `${i + 1} ${o.text}`, data: o.data })) };
  return { text: `${text}\n${options.map((o, i) => `${i + 1} ${o.text}`).join("\n")}`, buttons: [] };
}

/**
 * A typed answer to a card with `count` options: its number, then anything the owner added. "2", "2, but keep the
 * old label" and "2 keep the label" are answers. "20 minutes", "2pm" and "2.5 hours" are only messages. `option` counts from 0.
 */
export function readReply(text: string, count: number): Reply | null {
  const m = /^\s*([1-9])(?:\s*[.,:;)\-–—]+(?!\s*\d)\s*|\s+|$)([\s\S]*)$/.exec(text);
  if (!m) return null;
  const n = Number(m[1]);
  return n <= count ? { option: n - 1, remark: m[2]!.trim().slice(0, 400) } : null;
}

/** The letters a card's options carry back on a pressed button. */
const APPROVAL_LETTER: Record<ApprovalAnswer["decision"], string> = { once: "o", always: "a", deny: "d" };
const MESSAGE_LETTERS = ["s", "a", "d"];

/** A card's answers, in the order of their numbers: the yes first, the no last. An approval's are the ones Opal's own card has. */
export function optionsOf(asked: Asked): Option[] {
  if ("approval" in asked) {
    const answers = approvalAnswers({ action: asked.over ? TAKE_OVER : "", ...(asked.once ? { onceOnly: true as const } : {}) });
    return answers.map((a) => ({ text: a.label, data: `ap|${asked.hatchling}|${asked.approval}|${APPROVAL_LETTER[a.decision]}` }));
  }
  if ("message" in asked) return ["Send", "Always", "Deny"].map((text, i) => ({ text, data: `ms|${asked.message}|${MESSAGE_LETTERS[i]}` }));
  return asked.options.map((text, i) => ({ text, data: `lo|${asked.local}|${i}` }));
}

/**
 * The answer a card has besides its own when it is better looked at than read: a private link to it, for five
 * minutes. It decides nothing, so the card stays. plan/52-private-links.md.
 */
export function linkOf(asked: Asked): Option | null {
  if ("approval" in asked) return asked.over ? { text: "Open screen", data: `ln|${asked.hatchling}|${asked.approval}` } : null;
  return "local" in asked && asked.link ? { text: "Open in Opal", data: `ll|${asked.local}` } : null;
}
