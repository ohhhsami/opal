// What the owner has picked on the canvas: cards, drawn lines and the other things put down by hand, together.
// A picked set moves, is removed, is copied and is restyled as one. Lines and things are also resized from the
// handles on the box around the set (resize.ts). A group is picked whole; a double-click goes one level in, to one member of
// it, and Escape comes back out.
import { type BoardItem, type Card, type InkColour, type InkStroke, newId } from "@egg/schema";
import { useSyncExternalStore } from "react";
import { del, post } from "../api.ts";
import { getState, setState, toast } from "../state.ts";
import { canvas, dragCard, dropCard, landing } from "./canvas-store.ts";
import { carried, removeItems, saveItems } from "./items.ts";
import { apply, type Box, even, type Live, liveBox, resized, scaled, STILL } from "./resize.ts";
import { inkBounds } from "./whiteboard.ts";

export { apply, type Box, type Live, liveBox, transformOf } from "./resize.ts";
/** `inside` is the group a double-click went into: its members are picked one by one until Escape. */
export type Selection = { ids: string[]; live: Live | null; inside: string | null };

let sel: Selection = { ids: [], live: null, inside: null };
const listeners = new Set<() => void>();
const emit = (next: Partial<Selection>) => { sel = { ...sel, ...next }; for (const l of listeners) l(); };
export const useSelection = (): Selection => useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l); }, () => sel);
export const selection = () => sel;

export const isInk = (id: string) => id.startsWith("ink_");
export const isItem = (id: string) => id.startsWith("bi_");
export const select = (ids: string[]) => emit({ ids: [...new Set(ids)], live: null, inside: null });
export const clearSelection = () => { if (sel.ids.length || sel.live || sel.inside) emit({ ids: [], live: null, inside: null }); };

/** The group something is in, whatever kind of thing it is. */
export function groupOf(id: string): string | undefined {
  const s = getState();
  return (isInk(id) ? s.ink.find((k) => k.id === id)?.group : isItem(id) ? s.items.find((i) => i.id === id)?.group : s.cards.find((c) => c.id === id)?.group) ?? undefined;
}
const members = (group: string) => { const s = getState(); return [...s.cards.filter((c) => c.group === group).map((c) => c.id), ...s.ink.filter((k) => k.group === group).map((k) => k.id), ...s.items.filter((i) => i.group === group).map((i) => i.id)]; };
/** What a click on one thing picks: its whole group, unless a double-click has gone inside that group. */
const reach = (id: string) => { const g = groupOf(id); return g && g !== sel.inside ? members(g) : [id]; };

/** A click on something: with Shift it is added or taken away; without, it is picked alone, unless already picked, so the set can be dragged. */
export function pick(id: string, add: boolean): void {
  const them = reach(id);
  if (add) return select(sel.ids.includes(id) ? sel.ids.filter((x) => !them.includes(x)) : [...sel.ids, ...them]);
  if (!sel.ids.includes(id)) emit({ ids: them, live: null, inside: sel.inside && groupOf(id) === sel.inside ? sel.inside : null });
}

/** A double-click on a member of a group goes one level in and picks that member alone. */
export function goInside(id: string): boolean {
  const g = groupOf(id);
  if (!g || sel.inside === g) return false;
  emit({ ids: [id], live: null, inside: g });
  return true;
}

/** Escape: out of a group to the whole of it, else let go of everything. */
export function stepOut(): void {
  if (sel.inside) { const g = sel.inside; emit({ ids: members(g), live: null, inside: null }); return; }
  clearSelection();
}

/** Puts what is picked in one group, or takes the groups apart. */
export function groupSelection(on: boolean): void {
  if (!sel.ids.length) return;
  const group = on ? newId("card").replace("card_", "g_") : undefined;
  const s = getState();
  saveInk(s.ink.filter((k) => sel.ids.includes(k.id)).map((k) => withGroup(k, group)));
  saveItems(s.items.filter((i) => sel.ids.includes(i.id)).map((i) => withGroup(i, group)));
  for (const c of s.cards) if (sel.ids.includes(c.id)) saveCard(withGroup(c, group));
  emit({ inside: null });
}
function withGroup<T extends { group?: string }>(x: T, group: string | undefined): T { const { group: _was, ...rest } = x; return (group ? { ...rest, group } : rest) as T; }

/** Lifts the picked things above the rest, or puts them beneath. Sections stay beneath everything. */
export function restack(up: boolean): void {
  const all = getState().items.filter((i) => i.kind !== "section");
  const picked = all.filter((i) => sel.ids.includes(i.id));
  if (!picked.length) return;
  const edge = up ? Math.max(0, ...all.map((i) => i.z ?? 0)) : Math.min(1, ...all.map((i) => i.z ?? 1));
  saveItems(picked.map((i, n) => ({ ...i, z: up ? edge + 1 + n : edge - picked.length + n })));
}

const union = (boxes: Box[]): Box | null => {
  if (!boxes.length) return null;
  const x = Math.min(...boxes.map((b) => b.x)), y = Math.min(...boxes.map((b) => b.y));
  return { x, y, w: Math.max(...boxes.map((b) => b.x + b.w)) - x, h: Math.max(...boxes.map((b) => b.y + b.h)) - y };
};

/** The box around everything picked, as it is shown now. */
export function selectionBox(ids: string[], ink: readonly InkStroke[], live: Live | null, items: readonly BoardItem[] = getState().items): Box | null {
  const c = canvas();
  const cards = ids.filter((id) => !isInk(id) && !isItem(id) && c.pos[id] && c.size[id]).map((id) => ({ ...c.pos[id]!, ...c.size[id]! }));
  const lines = inkBounds(ink.filter((k) => ids.includes(k.id)));
  const things = items.filter((i) => ids.includes(i.id)).map((i) => liveBox(i, live));
  return union([...cards, ...(lines ? [liveBox(lines, live)] : []), ...things]);
}

/** Every card, line and thing on the canvas with its box, for working out what a section holds. */
function everything(): { id: string; box: Box }[] {
  const c = canvas(), s = getState();
  return [
    ...s.cards.filter((x) => c.pos[x.id] && c.size[x.id]).map((x) => ({ id: x.id, box: { ...c.pos[x.id]!, ...c.size[x.id]! } })),
    ...s.ink.map((k) => ({ id: k.id, box: inkBounds([k])! })),
    ...s.items.map((i) => ({ id: i.id, box: i as Box })),
  ];
}

/** A move begins: a picked section takes everything whose centre is inside it along. */
export function beginMove(): void {
  const sections = getState().items.filter((i) => i.kind === "section" && sel.ids.includes(i.id));
  if (!sections.length) return;
  const all = everything();
  const more = sections.flatMap((s) => carried(s, all));
  if (more.some((id) => !sel.ids.includes(id))) emit({ ids: [...new Set([...sel.ids, ...more])] });
}

const overlaps = (a: Box, b: Box) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const inside = (r: Box, x: number, y: number) => x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;

/** Everything a dragged box takes in: cards it touches, and lines with any part inside it. */
export function within(r: Box, ink: readonly InkStroke[]): string[] {
  const c = canvas();
  const cards = Object.keys(c.pos).filter((id) => c.size[id] && getState().cards.some((x) => x.id === id) && overlaps(r, { ...c.pos[id]!, ...c.size[id]! }));
  // A section is taken in only whole, so a box drawn inside one picks what is in it, not the section.
  const things = getState().items.filter((i) => (i.kind === "section" ? i.x >= r.x && i.y >= r.y && i.x + i.w <= r.x + r.w && i.y + i.h <= r.y + r.h : overlaps(r, i))).map((i) => i.id);
  const lines = ink.filter((k) => {
    const p = k.points;
    for (let i = 0; i < p.length; i += 2) {
      if (inside(r, p[i]!, p[i + 1]!)) return true;
      // Between two points far apart, as on an arrow, look along the line too.
      if (i + 3 < p.length) for (let t = 0.1; t < 1; t += 0.1) if (inside(r, p[i]! + (p[i + 2]! - p[i]!) * t, p[i + 1]! + (p[i + 3]! - p[i + 1]!) * t)) return true;
    }
    return false;
  }).map((k) => k.id);
  // Whatever is in a group brings the rest of its group.
  return [...new Set([...cards, ...lines, ...things].flatMap((id) => reach(id)))];
}

/** Moves the picked set by a step on screen. Cards move at once; lines are moved for show, and kept on release. */
export function nudge(dx: number, dy: number, zoom: number): void {
  for (const id of sel.ids) if (!isInk(id)) dragCard(id, dx, dy);
  if (sel.ids.some((id) => isInk(id) || isItem(id))) { const l = sel.live ?? STILL; emit({ live: { ...l, dx: l.dx + dx / zoom, dy: l.dy + dy / zoom } }); }
}

/** Shows the picked lines and things as a handle is resizing them. Kept on release. */
export function resizeTo(live: Live): void { emit({ live }); }

function saveInk(strokes: InkStroke[]): void {
  if (!strokes.length) return;
  const byId = new Map(strokes.map((s) => [s.id, s]));
  setState((s) => ({ ink: [...s.ink.filter((k) => !byId.has(k.id)), ...strokes] }));
  for (const stroke of strokes) void post("/api/ink", { stroke }).catch((e: Error) => toast(e.message));
}

function saveCard(card: Card): void {
  setState((s) => ({ cards: s.cards.some((c) => c.id === card.id) ? s.cards.map((c) => (c.id === card.id ? card : c)) : [...s.cards, card] }));
  void post("/api/cards", { card }).catch((e: Error) => toast(e.message));
}

/** Lets go: cards keep their new places and lines their new shape. */
export function settleSelection(): void {
  // One card let go of inside a section goes into it: back into its own, or into another, taking that topic.
  // A whole section, or several cards, moved over another stay where they are put.
  const one = sel.ids.filter((id) => !isInk(id) && !isItem(id)).length === 1;
  for (const id of sel.ids) if (!isInk(id) && !isItem(id)) {
    const into = one ? landing(id) : null;
    const at = dropCard(id);
    const card = getState().cards.find((c) => c.id === id);
    if (!card) continue;
    if (into) { const { at: _was, ...rest } = card; saveCard(into.join ? { ...rest, topic: into.join.slice(0, 40) } : rest); continue; }
    if (at && (card.at?.x !== at.x || card.at?.y !== at.y)) saveCard({ ...card, at });
  }
  const l = sel.live;
  if (l && (l.dx || l.dy || scaled(l))) {
    const round = (n: number) => Math.round(n * 10) / 10;
    saveInk(getState().ink.filter((k) => sel.ids.includes(k.id)).map((k) => {
      const points: number[] = [];
      for (let i = 0; i < k.points.length; i += 2) { const [x, y] = apply(l, k.points[i]!, k.points[i + 1]!); points.push(round(x), round(y)); }
      // A line grows thicker only when the set keeps its proportions: stretched one way, it keeps its width.
      return { ...k, points, width: even(l) ? Math.max(1, Math.min(40, round(k.width * l.kx))) : k.width };
    }));
    saveItems(getState().items.filter((i) => sel.ids.includes(i.id)).map((i) => resized(i, l)));
  }
  emit({ live: null });
}

export function removeSelection(): void {
  const lines = sel.ids.filter(isInk);
  if (lines.length) {
    const gone = new Set(lines);
    setState((s) => ({ ink: s.ink.filter((k) => !gone.has(k.id)) }));
    void post("/api/ink/remove", { ids: lines }).catch((e: Error) => toast(e.message));
  }
  removeItems(sel.ids.filter(isItem));
  for (const id of sel.ids) if (!isInk(id) && !isItem(id)) {
    setState((s) => ({ cards: s.cards.filter((c) => c.id !== id) }));
    void del(`/api/cards/${id}`).catch((e: Error) => toast(e.message));
  }
  clearSelection();
}

/** Copies the picked set a little below and to the right, and picks the copies. */
export function duplicateSelection(): void {
  const c = canvas(), step = 24, made: string[] = [];
  // Copies of a group are a group of their own.
  const groups = new Map<string, string>();
  const regroup = <T extends { group?: string }>(x: T): T => { if (!x.group) return x; if (!groups.has(x.group)) groups.set(x.group, newId("card").replace("card_", "g_")); return { ...x, group: groups.get(x.group)! }; };
  for (const id of sel.ids) {
    if (isInk(id) || isItem(id)) continue;
    const card = getState().cards.find((x) => x.id === id), p = c.pos[id];
    if (!card || !p || card.kind === "choice") continue;
    const copy: Card = regroup({ ...card, id: newId("card"), at: { x: Math.round(p.x + step), y: Math.round(p.y + step) } });
    delete copy.by;
    made.push(copy.id);
    saveCard(copy);
  }
  const lines = getState().ink.filter((k) => sel.ids.includes(k.id)).map((k) => regroup({ ...k, id: newId("card").replace("card_", "ink_"), points: k.points.map((n) => n + step) }));
  saveInk(lines);
  const things = getState().items.filter((i) => sel.ids.includes(i.id)).map((i) => regroup({ ...i, id: newId("card").replace("card_", "bi_"), x: i.x + step, y: i.y + step }));
  saveItems(things);
  select([...made, ...lines.map((k) => k.id), ...things.map((i) => i.id)]);
}

const CARD_TINTS = ["blue", "red", "green", "amber", "violet"] as const;

/** Gives the picked lines and things a colour, and tints the picked notes that are cards. */
export function recolour(colour: InkColour): void {
  saveInk(getState().ink.filter((k) => sel.ids.includes(k.id) && k.colour !== colour).map((k) => ({ ...k, colour })));
  saveItems(getState().items.filter((i) => sel.ids.includes(i.id) && i.colour !== colour).map((i) => ({ ...i, colour })));
  const tint = CARD_TINTS.find((t) => t === colour);
  if (tint || colour === "ink") for (const card of getState().cards) if (sel.ids.includes(card.id) && card.at && card.kind === "note") {
    const { tint: _was, ...content } = card.content;
    saveCard({ ...card, content: tint ? { ...content, tint } : content });
  }
}

type Kind = BoardItem["kind"];
/** Which kinds of thing each part of a look belongs to. */
const FITS: Record<string, readonly Kind[]> = {
  size: ["note", "text", "shape", "table"], font: ["note", "text", "shape", "table"], face: ["note", "text", "shape", "section", "table"],
  bold: ["note", "text", "shape", "section"], italic: ["note", "text", "shape", "section"], underline: ["note", "text", "shape"], strike: ["note", "text", "shape"],
  align: ["note", "text", "shape", "table"], valign: ["note", "shape"], shape: ["shape"], fill: ["shape", "section", "badge", "sticker"],
  stroke: ["shape", "section"], line: ["shape", "section"], header: ["table"], icon: ["sticker"],
};
export type Look = Partial<Pick<BoardItem, "size" | "font" | "face" | "bold" | "italic" | "underline" | "strike" | "align" | "valign" | "shape" | "fill" | "stroke" | "line" | "header" | "icon">>;
export type LineLook = { width?: number; dash?: "solid" | "dashed" | "dotted"; heads?: "end" | "both" | "none" };

/** Changes how the picked things look. Only what applies to each is changed. A part given as undefined goes back to how it is by default. */
export function restyle(look: Look, line: LineLook = {}): void {
  const { width, dash, heads } = line;
  if (width || dash || heads) saveInk(getState().ink.filter((k) => sel.ids.includes(k.id)).flatMap((k) => {
    const { dash: _d, heads: _h, ...rest } = k;
    const next: InkStroke = { ...rest, ...(k.dash ? { dash: k.dash } : {}), ...(k.heads ? { heads: k.heads } : {}) };
    // The highlighter keeps its own width.
    if (width && k.width < 18) next.width = width;
    if (dash) { delete next.dash; if (dash !== "solid") next.dash = dash; }
    if (heads && k.arrow) { delete next.heads; if (heads !== "end") next.heads = heads; }
    return [next];
  }));
  saveItems(getState().items.filter((i) => sel.ids.includes(i.id)).flatMap((i) => {
    const own = Object.fromEntries(Object.entries(look).filter(([k]) => FITS[k]?.includes(i.kind)));
    return Object.keys(own).length ? [{ ...i, ...own }] : [];
  }));
}
