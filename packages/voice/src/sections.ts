// The canvas as sections: cards on the same topic sit together under a heading, and a new topic starts a new
// section beneath. So what belongs together is seen before anything is read. Like placement, this is the
// page's work: the model names a topic and never a position.
import type { Point, Rect, Size } from "./placement.ts";

export type SectionCard = Size & { id: string; topic: string | null };
export type Section = Rect & { key: string; topic: string | null; ids: string[] };

/** Between cards of one section. */
export const CARD_GAP = 28;
/** Between one section and the next. */
export const SECTION_GAP = 76;
/** Room above a section's cards for its heading. */
export const HEADING = 46;
/** Room around a section's cards inside its frame. */
export const PAD = 22;

/** Two topics are the same when they read the same, whatever the capitals and spaces. */
export const topicKey = (topic: string | null | undefined): string => (topic ?? "").trim().replace(/\s+/g, " ").toLowerCase();

/**
 * A card that names no topic belongs with the one it was put beside, or else with the card before it: someone
 * adding to a subject does not start a new one by saying nothing.
 */
export function resolveTopics(cards: { id: string; topic?: string | null; nextTo?: string }[]): Record<string, string | null> {
  const out: Record<string, string | null> = {};
  let previous: string | null = null;
  for (const card of cards) {
    const named = card.topic?.trim() || null;
    const beside = card.nextTo !== undefined && card.nextTo in out ? out[card.nextTo]! : null;
    previous = out[card.id] = named ?? beside ?? previous;
  }
  return out;
}

/**
 * Sections stacked top to bottom in the order their topics first appeared. Inside one, cards run left to right
 * and wrap, like words on a line, so a wide canvas fills across before it grows down. Cards with no topic at
 * all form one section without a heading. Whatever the owner placed by hand (`avoid`) is never covered: a
 * section that would land on it moves down past it.
 */
export function layoutSections(cards: SectionCard[], maxWidth: number, avoid: Rect[] = []): { positions: Record<string, Point>; sections: Section[] } {
  const groups = new Map<string, { topic: string | null; cards: SectionCard[] }>();
  for (const card of cards) {
    const key = topicKey(card.topic);
    const group = groups.get(key) ?? { topic: card.topic?.trim() || null, cards: [] };
    group.cards.push(card);
    groups.set(key, group);
  }
  const positions: Record<string, Point> = {};
  const sections: Section[] = [];
  const inner = Math.max(240, maxWidth - PAD * 2);
  let top = 0;
  for (const [key, group] of groups) {
    const heading = group.topic ? HEADING : 0;
    const local: Record<string, Point> = {};
    let x = 0, y = 0, row = 0, widest = 0;
    for (const card of group.cards) {
      if (x > 0 && x + card.w > inner) { x = 0; y += row + CARD_GAP; row = 0; }
      local[card.id] = { x: PAD + x, y: heading + PAD + y };
      x += card.w + CARD_GAP;
      row = Math.max(row, card.h);
      widest = Math.max(widest, x - CARD_GAP);
    }
    const w = widest + PAD * 2, h = heading + PAD + y + row + PAD;
    // Down past anything placed by hand that it would cover.
    for (let tries = 0; tries < 50; tries++) {
      const hit = avoid.filter((r) => r.x < w && r.x + r.w > 0 && r.y < top + h && r.y + r.h > top);
      if (!hit.length) break;
      top = Math.max(...hit.map((r) => r.y + r.h)) + SECTION_GAP;
    }
    for (const [id, p] of Object.entries(local)) positions[id] = { x: p.x, y: top + p.y };
    const section: Section = { key, topic: group.topic, ids: group.cards.map((c) => c.id), x: 0, y: top, w, h };
    sections.push(section);
    top += h + SECTION_GAP;
  }
  return { positions, sections };
}

/** How near two placed cards on one topic must be to share a frame. */
const NEAR = 80;

/**
 * Frames for the cards the owner placed by hand. A placed card keeps its topic's frame and heading around it, so
 * moving a card never strips it of what it is about. Placed cards on one topic that sit near each other share
 * one frame; one moved far away gets a frame of its own. Cards with no topic have no frame.
 */
export function placedFrames(cards: (Rect & { id: string; topic: string | null })[]): Section[] {
  const near = (a: Rect, b: Rect) => a.x - NEAR < b.x + b.w && b.x - NEAR < a.x + a.w && a.y - NEAR < b.y + b.h && b.y - NEAR < a.y + a.h;
  const frames: Section[] = [];
  const byTopic = new Map<string, typeof cards>();
  for (const c of cards) if (c.topic?.trim()) byTopic.set(topicKey(c.topic), [...(byTopic.get(topicKey(c.topic)) ?? []), c]);
  for (const [key, group] of byTopic) {
    // Clusters of cards that touch or nearly touch, grown until nothing more joins.
    const left = [...group];
    let n = 0;
    while (left.length) {
      const cluster = [left.shift()!];
      for (let grew = true; grew;) {
        grew = false;
        for (let i = left.length - 1; i >= 0; i--) if (cluster.some((c) => near(c, left[i]!))) { cluster.push(...left.splice(i, 1)); grew = true; }
      }
      const x = Math.min(...cluster.map((c) => c.x)) - PAD, y = Math.min(...cluster.map((c) => c.y)) - PAD - HEADING;
      frames.push({ key: `placed:${key}:${n++}`, topic: group[0]!.topic!.trim(), ids: cluster.map((c) => c.id), x, y, w: Math.max(...cluster.map((c) => c.x + c.w)) + PAD - x, h: Math.max(...cluster.map((c) => c.y + c.h)) + PAD - y });
    }
  }
  return frames;
}

/** The section a card is in. */
export const sectionOf = (sections: Section[], id: string): Section | undefined => sections.find((s) => s.ids.includes(id));

/**
 * Which card a piece of speech is about: the last one whose title, or whose section's topic, is named in it.
 * Short names are skipped: a word like "Plan" turns up in talk about anything.
 */
export function mentioned(text: string, cards: { id: string; title?: string | null; topic?: string | null }[]): string | null {
  const said = ` ${text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ")} `;
  let best: { id: string; at: number } | null = null;
  const consider = (name: string | null | undefined, id: string, least: number): void => {
    const words = (name ?? "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
    if (words.length < least) return;
    const at = said.lastIndexOf(` ${words} `);
    if (at >= 0 && (!best || at > best.at)) best = { id, at };
  };
  const topics = new Set<string>();
  for (const card of cards) {
    consider(card.title, card.id, 5);
    // A topic stands for its first card: that is where its section starts.
    const key = topicKey(card.topic);
    if (key && !topics.has(key)) { topics.add(key); consider(card.topic, card.id, 4); }
  }
  return (best as { id: string } | null)?.id ?? null;
}
