// Rules about text that hold everywhere a hatchling writes: on cards, in data, in names.
import type { CardContent, CardKind } from "./events.ts";

const EMOJI = /[\p{Extended_Pictographic}\u{1F1E6}-\u{1F1FF}\u{FE0F}\u{200D}]/u;
const EMOJI_ALL = /[\p{Extended_Pictographic}\u{1F1E6}-\u{1F1FF}\u{FE0F}\u{200D}]/gu;

/** Egg never shows emoji. Meaning is carried by an icon from the set and by a tone. */
export const hasEmoji = (s: string): boolean => EMOJI.test(s);
export const stripEmoji = (s: string): string => s.replace(EMOJI_ALL, "").replace(/ {2,}/g, " ").trim();

/** True if any string anywhere inside a value holds emoji. */
export function emojiIn(value: unknown): boolean {
  if (typeof value === "string") return hasEmoji(value);
  if (Array.isArray(value)) return value.some(emojiIn);
  if (value && typeof value === "object") return Object.values(value).some(emojiIn);
  return false;
}

/** The most text a note may carry as one block, before it has to become points. */
export const NOTE_MAX_CHARS = 220;
export const NOTE_MAX_LINES = 3;

/**
 * Why a card would be hard to read, as an instruction to whoever made it, or null when it is fine.
 * A card is read at a glance. A wall of text is sent back to be broken into points.
 */
export function cardProblem(kind: CardKind | string, content: CardContent): string | null {
  if (emojiIn(content)) return "No emoji, anywhere. Give a point an icon name and a tone instead.";
  if (kind === "image") {
    if (!content.url && !content.frames?.length) return "A picture card needs url (a picture id from the picture tool) or frames.";
    if ((content.text?.length ?? 0) > 110) return "A picture's caption is a few words, at most 110 characters.";
    return null;
  }
  if (kind === "file" && !content.file) return "A file card needs file: a file id from the file tool.";
  if (kind !== "note") return null;
  const text = content.text?.trim() ?? "";
  const lines = text.split(/\n+/).filter((l) => l.trim()).length;
  if (text.length > NOTE_MAX_CHARS || lines > NOTE_MAX_LINES) {
    return `Too much text for a note (${text.length} characters, ${lines} lines). Keep text to one or two short sentences and put the rest in items: up to 8 points, each a label of a few words with an icon name and a tone (green good, amber attention, red problem, blue information, violet idea), plus at most one short line of text. Or use a table, chart or view card.`;
  }
  if (!text && !content.items?.length) return "A note needs text or items.";
  return null;
}
