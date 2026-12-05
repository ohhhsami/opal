import type { BoardItem, InkStroke } from "@egg/schema";
import { visibleFocus } from "./screen.ts";
import { getState } from "../state.ts";

/** The user's hand-drawn lines, in a few words. */
const drawingOf = (ink: InkStroke[], items: BoardItem[]): string | null => {
  const things = thingsOf(items);
  if (!ink.length) return things || null;
  const arrows = ink.filter((k) => k.arrow).length, lines = ink.length - arrows;
  const colours = [...new Set(ink.map((k) => k.colour))].map((c) => (c === "ink" ? "black" : c));
  return [lines ? `${lines} line${lines === 1 ? "" : "s"}` : "", arrows ? `${arrows} arrow${arrows === 1 ? "" : "s"}` : ""].filter(Boolean).join(" and ") + ` in ${colours.join(", ")}` + (things ? `; ${things}` : "");
};

/** What else the user put down, by name: sections by title, words and shapes by what they say, badges by number. */
function thingsOf(items: BoardItem[]): string {
  const said = (i: BoardItem) => (i.text ?? "").replace(/\s+/g, " ").trim().slice(0, 40);
  const count = (kind: BoardItem["kind"], one: string) => { const n = items.filter((i) => i.kind === kind).length; return n ? `${n} ${one}${n === 1 ? "" : "s"}` : ""; };
  return [
    ...items.filter((i) => i.kind === "section").map((i) => `section ${said(i) || "untitled"}`),
    ...items.filter((i) => (i.kind === "note" || i.kind === "text" || i.kind === "shape") && said(i)).slice(0, 8).map((i) => `${i.kind === "shape" ? i.shape ?? "box" : i.kind} "${said(i)}"`),
    count("table", "table"), count("badge", "numbered badge"), count("sticker", "sticker"),
  ].filter(Boolean).join(", ");
}

export const voiceSnapshot = () => {
  const s = getState();
  const canvas = s.nav.stage === "open" && !s.nav.record && !s.nav.overlay;
  return {
    page: !canvas && !s.nav.overlay && s.nav.page && !s.nav.room ? s.definition.pages[s.nav.page]?.title ?? null : null,
    focus: visibleFocus(globalThis.document?.querySelector('[role="dialog"]')),
    selection: s.nav.record ? [s.nav.record] : [],
    // A note the user wrote has no title: its words are what it is called.
    cards: (canvas ? s.cards : []).map((c) => ({ id: c.id, kind: c.kind, title: c.content.title || (c.at ? c.content.text : undefined) })),
    drawing: canvas ? drawingOf(s.ink, s.items) : null,
  };
};
