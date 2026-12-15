// The canvas: where cards sit and how the view is panned and zoomed. Placement is done by the page:
// nobody, model or user, ever supplies coordinates. Cards sit in sections by topic, and the view follows
// whatever was just drawn or is being talked about, unless your own hand is on it.
import type { Arrangement } from "@egg/schema";
import { arrange, layoutSections, place, placedFrames, type PlacedCard, type Rect, type Section, sectionOf, type Side, topicKey } from "@egg/voice";
import { useSyncExternalStore } from "react";
import { getState } from "../state.ts";
import { hasFloor } from "./floor.ts";
import { shown } from "./showing.ts";

export type CanvasState = {
  pos: Record<string, { x: number; y: number }>; size: Record<string, { w: number; h: number }>; pan: { x: number; y: number }; zoom: number;
  links: { from: string; to: string; label?: string }[];
  /** The frames and headings of the topics on the canvas. */
  sections: Section[];
  /** The card the view was last brought to: lit for a moment so the eye finds it. */
  spot: string | null;
  /** Set while the view is being moved for you, so it glides. Your own moves are instant. */
  glide: boolean;
};
let state: CanvasState = { pos: {}, size: {}, pan: { x: 0, y: 0 }, zoom: 1, links: [], sections: [], spot: null, glide: false };
let view = { w: 800, h: 600 };
/** A few cards are shown larger than life, so a big canvas is used rather than left empty. */
const MAX_FIT = 1.3;
/** Below this, text on a card is too small to read. */
const READABLE = 0.78;
/** After you move the canvas yourself, it is left where you put it for this long. */
const GRACE_MS = 2500;
const SPOT_MS = 2400;
const listeners = new Set<() => void>();
/** Once you move the canvas yourself, it keeps your zoom until you ask it to fit again. */
let manual = false;
let touched = 0;
let picked = 0;
let holding = false;
let following = 0;
let unspot: ReturnType<typeof setTimeout> | null = null;
/** What each card is about and where it comes in order. The page tells the canvas; the canvas lays out. */
let meta: Record<string, { topic: string | null; order: number; at?: { x: number; y: number } }> = {};
/** Cards you dragged stay where you put them. */
const pinned = new Set<string>();
/** Cards under your hand right now: their stored place is not put back while you move them. */
const dragging = new Set<string>();
/** A template the model chose is in charge of positions, for a canvas with no topics. */
let templated = false;
const history: CanvasState[] = [];

const set = (patch: Partial<CanvasState>) => { state = { ...state, ...patch }; for (const l of listeners) l(); };
export const useCanvas = (): CanvasState => useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l); }, () => state);
export const canvas = () => state;
export const setView = (w: number, h: number) => { view = { w, h }; };
/** Your finger or mouse is down on the canvas: nothing moves it but you. */
const handListeners = new Set<() => void>();
const watchHand = (listener: () => void) => { handListeners.add(listener); return () => handListeners.delete(listener); };
export const useCanvasHeld = (): boolean => useSyncExternalStore(watchHand, () => holding);
export const hold = (down: boolean) => {
  if (down) touched = Date.now();
  if (holding === down) return;
  holding = down;
  for (const listener of handListeners) listener();
};

const placed = (): PlacedCard[] => Object.entries(state.pos).filter(([id]) => state.size[id]).map(([id, p]) => ({ id, ...p, ...state.size[id]! }));
const visible = () => ({ x: -state.pan.x / state.zoom, y: -state.pan.y / state.zoom, w: view.w / state.zoom, h: view.h / state.zoom });
const rectOf = (id: string): Rect | null => (state.pos[id] && state.size[id] ? { ...state.pos[id]!, ...state.size[id]! } : null);
const hasTopics = () => Object.values(meta).some((m) => m.topic);

/** The box around everything drawn by hand, so Fit all shows it too. */
let inkBox: Rect | null = null;
export const setInkBox = (box: Rect | null) => { inkBox = box; };

/** Everything on the canvas, headings and drawing included. */
function bounds(): Rect | null {
  const rects: Rect[] = [...placed(), ...state.sections, ...(inkBox ? [inkBox] : [])];
  if (!rects.length) return null;
  const x = Math.min(...rects.map((r) => r.x)), y = Math.min(...rects.map((r) => r.y));
  return { x, y, w: Math.max(...rects.map((r) => r.x + r.w)) - x, h: Math.max(...rects.map((r) => r.y + r.h)) - y };
}

/** Lays every card out again in its section. Cards you dragged, and a canvas under a template, are left alone. */
function relayout(): void {
  if (templated) return;
  const cards = Object.keys(state.size).filter((id) => meta[id] && !pinned.has(id)).sort((a, b) => meta[a]!.order - meta[b]!.order)
    .map((id) => ({ id, ...state.size[id]!, topic: meta[id]!.topic }));
  const kept = Object.fromEntries(Object.entries(state.pos).filter(([id]) => pinned.has(id) && state.size[id]));
  // A card the owner put somewhere is where they put it, on every device and after a reload.
  for (const [id, m] of Object.entries(meta)) if (m.at && state.size[id] && !dragging.has(id)) kept[id] = m.at;
  // Placed cards keep their topic's frame around them. The rest are laid out around those frames, never under
  // them. A card still under the hand is not in the way yet.
  const frames = framesOf(kept);
  const avoid = [...frames.filter((f) => !f.ids.some((id) => dragging.has(id))), ...Object.entries(kept).filter(([id]) => !dragging.has(id) && !meta[id]?.topic).map(([id, p]) => ({ ...p, ...state.size[id]! }))];
  const { positions, sections } = layoutSections(cards, Math.max(900, view.w), avoid);
  set({ pos: { ...kept, ...positions }, sections: [...sections, ...frames] });
}

function framesOf(pos: Record<string, { x: number; y: number }>): Section[] {
  return placedFrames(Object.entries(pos).filter(([id]) => state.size[id] && meta[id]).map(([id, p]) => ({ id, ...p, ...state.size[id]!, topic: meta[id]!.topic })));
}

/**
 * Where a card let go of should go. Inside its own topic's section, back into it; inside another topic's
 * section, into that one, taking its topic. Anywhere else, it stays where it was put.
 */
export function landing(id: string): { join: string | null } | null {
  const p = state.pos[id], s = state.size[id];
  if (!p || !s) return null;
  const cx = p.x + s.w / 2, cy = p.y + s.h / 2;
  const into = state.sections.find((x) => !x.key.startsWith("placed:") && x.topic && !x.ids.includes(id) && cx >= x.x && cx <= x.x + x.w && cy >= x.y && cy <= x.y + x.h);
  if (!into) return null;
  return { join: topicKey(into.topic) === topicKey(meta[id]?.topic) ? null : into.topic };
}

/** The page says what is on the canvas: each card's topic and its place in order. */
export function describe(items: { id: string; topic: string | null; order: number; at?: { x: number; y: number } }[]): void {
  const next = Object.fromEntries(items.map((i) => [i.id, { topic: i.topic, order: i.order, at: i.at }]));
  const same = Object.keys(next).length === Object.keys(meta).length && items.every((i) => meta[i.id]?.topic === i.topic && meta[i.id]?.order === i.order && meta[i.id]?.at?.x === i.at?.x && meta[i.id]?.at?.y === i.at?.y);
  // A card given a place stays there; one whose place was taken away goes back into its section.
  for (const i of items) if (i.at) pinned.add(i.id); else if (meta[i.id]?.at) pinned.delete(i.id);
  meta = next;
  if (!same) relayout();
}

/** Called once a card's content has been measured. Sizes come from measuring, never from the model. */
export function measured(id: string, w: number, h: number): void {
  const before = state.size[id];
  if (before && before.w === w && before.h === h) return;
  const fresh = !state.pos[id];
  if (fresh) history.push(state);
  set({ size: { ...state.size, [id]: { w, h } } });
  // A card the owner put down goes where they put it.
  const at = meta[id]?.at;
  if (at && !state.pos[id]) return set({ pos: { ...state.pos, [id]: at } });
  if (pinned.has(id)) return;
  relayout();
  // Something new is the thing to look at, unless a hatchling without the floor put it there.
  const by = getState().cards.find((c) => c.id === id)?.by;
  if (fresh && (!by || hasFloor(by))) follow(id);
}

/** A card takes over the place a placeholder was holding for it. */
export function adopt(from: string, to: string): void {
  if (!state.size[from] || from === to) return;
  const { [from]: p, ...pos } = state.pos;
  const { [from]: s, ...size } = state.size;
  if (meta[from]) { meta = { ...meta, [to]: meta[from]! }; delete meta[from]; }
  set({ pos: p ? { ...pos, [to]: p } : pos, size: { ...size, [to]: s! }, spot: state.spot === from ? to : state.spot, sections: state.sections.map((x) => (x.ids.includes(from) ? { ...x, ids: x.ids.map((i) => (i === from ? to : i)) } : x)) });
}

/**
 * How much of the canvas can be seen top to bottom. What is being said is shown over its lower edge, and a card
 * framed underneath that would be hidden by the very words about it.
 */
function clearHeight(): number {
  const area = document.querySelector(".canvas")?.getBoundingClientRect();
  const words = document.querySelector(".captions")?.getBoundingClientRect();
  const covered = area && words && words.height > 0 ? Math.max(0, area.bottom - words.top) : 0;
  return view.h - Math.min(covered, view.h * 0.45);
}

/** How much of the canvas can be seen across. The column of what waits covers its right edge, while it holds anything. */
function clearWidth(): number {
  const area = document.querySelector(".canvas")?.getBoundingClientRect();
  const column = document.querySelector(".side-column")?.getBoundingClientRect();
  const covered = area && column && column.height > 0 ? Math.max(0, area.right - column.left + 12) : 0;
  return Math.max(view.w * 0.55, view.w - covered);
}

function centred(target: Rect, zoom: number): { x: number; y: number } {
  const h = clearHeight(), w = clearWidth();
  // Something taller than the view is shown from its top, where its heading is.
  const y = target.h * zoom > h - 48 ? 24 - target.y * zoom : (h - target.h * zoom) / 2 - target.y * zoom;
  return { x: (w - target.w * zoom) / 2 - target.x * zoom, y };
}
const fitOf = (r: Rect): number => Math.min((clearWidth() - 72) / r.w, (clearHeight() - 56) / r.h);

/** Brings the view to a card: all of the canvas while that stays readable, else the card's section, else the card. */
function frame(id: string): void {
  const card = rectOf(id), all = bounds();
  if (!card || !all || view.w < 40) return;
  if (!manual && fitOf(all) >= READABLE) { const zoom = Math.min(MAX_FIT, fitOf(all)); return set({ zoom, pan: centred(all, zoom), glide: true }); }
  const section = sectionOf(state.sections, id);
  const target = section && fitOf(section) >= READABLE ? section : card;
  const zoom = manual ? Math.max(0.4, Math.min(state.zoom, fitOf(target))) : Math.max(READABLE, Math.min(1.1, fitOf(target)));
  // Where you have set the view yourself and the card is already in it, nothing moves.
  const v = visible();
  if (manual && zoom === state.zoom && card.x >= v.x + 8 && card.y >= v.y + 8 && card.x + card.w <= v.x + clearWidth() / zoom - 8 && card.y + card.h <= v.y + v.h - 8) return;
  set({ zoom, pan: centred(target, zoom), glide: true });
}

/**
 * Lights a card and brings it into view: the one just drawn, or the one being talked about. The owner's hand comes
 * first, unless the owner asked for this card (`asked`). A card the view reaches is off the list of what waits to be shown.
 */
export function follow(id: string, asked = false): void {
  if (!state.size[id]) return;
  if (unspot) clearTimeout(unspot);
  set({ spot: id });
  unspot = setTimeout(() => set({ spot: null }), SPOT_MS);
  // A card the owner picked keeps the view a while against cards arriving after it.
  if (asked) picked = Date.now();
  else if (holding || Date.now() - Math.max(touched, picked) < GRACE_MS) return;
  cancelAnimationFrame(following);
  following = requestAnimationFrame(() => { frame(id); seen(); });
}

/** Whatever waits to be shown and now lies in view, on an open canvas, has been shown. */
function seen(): void {
  const nav = getState().nav;
  if (nav.stage !== "open" || nav.record || nav.overlay) return;
  // What is under the column of what waits, or under the words being said, has not been seen.
  const v = visible(), w = clearWidth() / state.zoom, h = clearHeight() / state.zoom;
  for (const x of getState().showing) {
    const r = rectOf(x.id);
    if (r && r.x >= v.x && r.y >= v.y && r.x + r.w <= v.x + w && r.y + r.h <= v.y + h) shown(x.id);
  }
}

/** Pan so a card is visible. */
export const reveal = (id: string): void => follow(id);

export function forget(id: string): void {
  const { [id]: _p, ...pos } = state.pos;
  const { [id]: _s, ...size } = state.size;
  pinned.delete(id);
  set({ pos, size, links: state.links.filter((l) => l.from !== id && l.to !== id), spot: state.spot === id ? null : state.spot });
  if (!Object.keys(size).length) { manual = false; templated = false; set({ zoom: 1, pan: { x: 0, y: 0 }, sections: [], glide: false }); } else relayout();
}

export function moveCard(id: string, nextTo: string, side: Side): void {
  const s = state.size[id];
  if (!s) return;
  history.push(state);
  pinned.add(id);
  relayout();
  const at = place({ size: s, cards: placed().filter((c) => c.id !== id), nextTo, side, pointer: null, now: Date.now(), view: visible() });
  set({ pos: { ...state.pos, [id]: at } });
}

export function dragCard(id: string, dx: number, dy: number): void {
  touched = Date.now();
  dragging.add(id);
  // A card you take hold of leaves its section, and the others close up behind it.
  if (!pinned.has(id)) { pinned.add(id); relayout(); }
  const p = state.pos[id];
  if (!p) return;
  const pos = { ...state.pos, [id]: { x: p.x + dx / state.zoom, y: p.y + dy / state.zoom } };
  // The frame goes with the card under the hand.
  const placed = Object.fromEntries(Object.entries(pos).filter(([k]) => pinned.has(k)));
  set({ pos, sections: [...state.sections.filter((x) => !x.key.startsWith("placed:")), ...framesOf(placed)] });
}

/** Lets go of a card that was being dragged. Returns where it now is, to be kept. */
export function dropCard(id: string): { x: number; y: number } | null {
  dragging.delete(id);
  const p = state.pos[id];
  return p ? { x: Math.round(p.x), y: Math.round(p.y) } : null;
}

/** Turns a point in the window into a point on the canvas. */
export function toCanvas(clientX: number, clientY: number): { x: number; y: number } {
  const area = document.querySelector(".canvas")?.getBoundingClientRect();
  return { x: (clientX - (area?.left ?? 0) - state.pan.x) / state.zoom, y: (clientY - (area?.top ?? 0) - state.pan.y) / state.zoom };
}

/** A layout template the page owns. The model picks a template; it never positions anything. Topics come first: a canvas that has them keeps its sections. */
export function applyArrangement(template: Arrangement, groups: Record<string, string> = {}): void {
  if (hasTopics()) return;
  const cards = placed().map((c) => ({ id: c.id, w: c.w, h: c.h, group: groups[c.id] }));
  if (!cards.length) return;
  history.push(state);
  templated = true;
  const out = arrange(template, cards as never);
  const pos = { ...state.pos };
  for (const [id, p] of Object.entries(out.positions)) pos[id] = p;
  const zoom = Math.max(0.35, Math.min(MAX_FIT, (view.w - 64) / out.size.w, (view.h - 64) / out.size.h));
  set({ pos, zoom, sections: [], glide: true, pan: { x: (view.w - out.size.w * zoom) / 2, y: Math.max(24, (view.h - out.size.h * zoom) / 2) } });
}

/** Fit all: every card and heading in view, however small that makes them. */
export function fitAll(): void {
  manual = false;
  const all = bounds();
  if (!all || view.w < 40) return;
  const zoom = Math.max(0.05, Math.min(MAX_FIT, fitOf(all)));
  set({ zoom, pan: centred(all, zoom), glide: true });
}

/** Frames the cards when the canvas opens or is resized. Cards are never shrunk until their text is too small to read: past that, the newest is shown. */
export function settle(): void {
  manual = false;
  const all = bounds();
  if (!all || view.w < 40) return;
  if (fitOf(all) >= READABLE) return fitAll();
  const last = Object.keys(state.size).filter((id) => meta[id]).sort((a, b) => meta[a]!.order - meta[b]!.order).at(-1) ?? placed().at(-1)?.id;
  if (last) frame(last);
}

export const link = (from: string, to: string, label?: string) => { history.push(state); set({ links: [...state.links.filter((l) => !(l.from === from && l.to === to)), { from, to, label }] }); };
export const panBy = (dx: number, dy: number) => { manual = true; touched = Date.now(); set({ glide: false, pan: { x: state.pan.x + dx, y: state.pan.y + dy } }); };

/** Zoom about a point, clamped 0.1 to 4. */
export function zoomBy(factor: number, cx: number, cy: number): void {
  manual = true;
  touched = Date.now();
  const zoom = Math.max(0.1, Math.min(4, state.zoom * factor));
  const k = zoom / state.zoom;
  set({ glide: false, zoom, pan: { x: cx - (cx - state.pan.x) * k, y: cy - (cy - state.pan.y) * k } });
}

/** Brings the view to a place the owner chose from the list of sections. It glides, and following leaves it there. */
export function goTo(target: Rect): void {
  if (view.w < 40) return;
  manual = true;
  touched = Date.now();
  const zoom = Math.max(0.2, Math.min(1.1, fitOf(target)));
  set({ zoom, pan: centred(target, zoom), glide: true });
}

/** Puts a point of the canvas in the middle of the view, at the zoom it has: a press on the small map. */
export function centreOn(x: number, y: number): void {
  manual = true;
  touched = Date.now();
  set({ glide: false, pan: { x: view.w / 2 - x * state.zoom, y: view.h / 2 - y * state.zoom } });
}

export function undoCanvas(): boolean {
  const before = history.pop();
  if (!before) return false;
  set({ ...before, spot: null });
  return true;
}
