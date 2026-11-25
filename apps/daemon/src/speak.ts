// Typed replies: one short sentence per bubble, and anything longer on a card.
import type { Stage } from "./stage.ts";

type Part = { kind: "bubble"; text: string } | { kind: "card"; card: { kind: string; content: Record<string, unknown> } };
type Parser = (text: string) => Part[];
let parser: Parser | null = null;

/** The voice package owns the reply format. The daemon uses its parser when present. */
export function setReplyParser(p: Parser): void { parser = p; }

const WORDS = 16;

function fallback(text: string): Part[] {
  const sentences = text.replace(/```[\s\S]*?```/g, " ").split(/(?<=[.!?])\s+/).map((s) => s.trim()).filter(Boolean);
  const parts: Part[] = [];
  const long: string[] = [];
  for (const s of sentences) {
    if (parts.length < 2 && s.split(/\s+/).length <= WORDS && !long.length) parts.push({ kind: "bubble", text: s });
    else long.push(s);
  }
  if (long.length) parts.push({ kind: "card", card: { kind: "note", content: { text: long.join(" ").slice(0, 1200) } } });
  return parts;
}

export function speak(stage: Stage, text: string, hatchling: string, run?: string, talk?: string): void {
  let parts: Part[];
  try { parts = (parser ?? fallback)(text); } catch { parts = fallback(text); }
  // Words in a talk, or from a helper, stay in that conversation rather than on the thread's canvas.
  const apart = !!talk || hatchling !== "h_first";
  for (const part of parts) {
    if (part.kind === "bubble") stage.bubble("hatchling", part.text, { hatchling, run, talk });
    else if (apart && part.card.kind === "note" && typeof part.card.content.text === "string") stage.bubble("hatchling", part.card.content.text, { hatchling, run, talk });
    else { try { stage.card({ ...part.card, by: hatchling }); } catch { /* a malformed card is dropped, never shown raw */ } }
  }
}
