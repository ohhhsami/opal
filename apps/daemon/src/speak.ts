// Typed replies: what a hatchling says stays in the conversation as bubbles. A card is made only on purpose, from what it wraps in a <canvas> tag.
import type { ChannelName } from "@egg/schema";
import type { Stage } from "./stage.ts";

type Part = { kind: "bubble"; text: string } | { kind: "card"; card: { kind: string; content: Record<string, unknown> } };
type Parser = (text: string) => Part[];
let parser: Parser | null = null;

/** The voice package owns the reply format. The daemon uses its parser when present. */
export function setReplyParser(p: Parser): void { parser = p; }

const WORDS = 16;

/** Without the parser: short sentences are a bubble each, and anything longer is one more bubble. */
function fallback(text: string): Part[] {
  const sentences = text.replace(/```[\s\S]*?```/g, " ").replace(/<\/?canvas>/gi, " ").split(/(?<=[.!?])\s+/).map((s) => s.trim()).filter(Boolean);
  const parts: Part[] = [];
  const long: string[] = [];
  for (const s of sentences) {
    if (parts.length < 2 && s.split(/\s+/).length <= WORDS && !long.length) parts.push({ kind: "bubble", text: s });
    else long.push(s);
  }
  if (long.length) parts.push({ kind: "bubble", text: long.join(" ").slice(0, 1200) });
  return parts;
}

/** `topic` names the piece of work beside the hatchling's own that the words come from. */
/** `here`: a helper doing work Opal handed it speaks in the owner's conversation, not its own. */
/** `channel`: the words also go out through that chat channel. */
export function speak(stage: Stage, text: string, hatchling: string, run?: string, talk?: string, topic?: string, here = false, channel?: ChannelName, thread?: string): void {
  let parts: Part[];
  try { parts = (parser ?? fallback)(text); } catch { parts = fallback(text); }
  // Words in a talk, or from a helper, stay in that conversation rather than on the thread's canvas.
  const apart = !!talk || (hatchling !== "h_first" && !here);
  for (const part of parts) {
    if (part.kind === "bubble") stage.bubble("hatchling", part.text, { hatchling, run, talk, topic, here, channel, thread });
    else if (apart && part.card.kind === "note" && typeof part.card.content.text === "string") stage.bubble("hatchling", part.card.content.text, { hatchling, run, talk, topic, here, channel, thread });
    // Something made apart (`makes.ts`, talks `m.…`) puts nothing on the owner's canvas.
    else if (!talk?.startsWith("m.")) { try { stage.card({ ...part.card, by: hatchling }, undefined, here && !talk ? thread : undefined); } catch { /* a malformed card is dropped, never shown raw */ } }
  }
}
