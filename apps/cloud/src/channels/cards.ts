// A card in the owner's chat: a question with numbered options. The number is on a button where the platform has
// buttons, and in the text where it has none. Either way the owner may type the number, and add a remark after it.
// Design: plan/23-channels.md, "Approvals and questions in the chat".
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
