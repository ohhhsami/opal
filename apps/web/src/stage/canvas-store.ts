// The canvas: where cards sit and how the view is panned and zoomed. Placement is done by the page:
// nobody, model or user, ever supplies coordinates.
import type { Arrangement } from "@egg/schema";
import { arrange, place, type PlacedCard, revealPan, type Side } from "@egg/voice";
import { useSyncExternalStore } from "react";

export type CanvasState = { pos: Record<string, { x: number; y: number }>; size: Record<string, { w: number; h: number }>; pan: { x: number; y: number }; zoom: number; links: { from: string; to: string; label?: string }[] };
let state: CanvasState = { pos: {}, size: {}, pan: { x: 0, y: 0 }, zoom: 1, links: [] };
let view = { w: 800, h: 600 };
let pointer: { x: number; y: number; at: number } | null = null;
/** A few cards are shown larger than life, so a big canvas is used rather than left empty. */
const MAX_FIT = 1.3;
const listeners = new Set<() => void>();
/** Once you move the canvas yourself, it stops reframing on its own until you ask it to fit again. */
let manual = false;
let fitting = 0;
const history: CanvasState[] = [];

const set = (patch: Partial<CanvasState>) => { state = { ...state, ...patch }; for (const l of listeners) l(); };
export const useCanvas = (): CanvasState => useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l); }, () => state);
export const canvas = () => state;
export const setView = (w: number, h: number) => { view = { w, h }; };
export const seePointer = (x: number, y: number) => { pointer = { x: (x - state.pan.x) / state.zoom, y: (y - state.pan.y) / state.zoom, at: Date.now() }; };

const placed = (): PlacedCard[] => Object.entries(state.pos).filter(([id]) => state.size[id]).map(([id, p]) => ({ id, ...p, ...state.size[id]! }));
const visible = () => ({ x: -state.pan.x / state.zoom, y: -state.pan.y / state.zoom, w: view.w / state.zoom, h: view.h / state.zoom });

/** Called once a card's content has been measured. Sizes come from measuring, never from the model. */
export function measured(id: string, w: number, h: number, hint?: { nextTo?: string; side?: Side }): void {
  const size = { ...state.size, [id]: { w, h } };
  if (state.pos[id]) return set({ size });
  const at = place({ size: { w, h }, cards: placed(), nextTo: hint?.nextTo, side: hint?.side, pointer, now: Date.now(), view: visible() });
  history.push(state);
  set({ size, pos: { ...state.pos, [id]: at } });
  if (manual) return reveal(id);
  // Left alone, the canvas keeps every card in view and as large as the space allows.
  cancelAnimationFrame(fitting);
  fitting = requestAnimationFrame(fitAll);
}

/** Pan so a card is visible. */
export function reveal(id: string): void {
  const p = state.pos[id], s = state.size[id];
  if (!p || !s) return;
  const next = revealPan(visible(), { ...p, ...s });
  set({ pan: { x: -next.x * state.zoom, y: -next.y * state.zoom } });
}

export function forget(id: string): void {
  const { [id]: _p, ...pos } = state.pos;
  const { [id]: _s, ...size } = state.size;
  set({ pos, size, links: state.links.filter((l) => l.from !== id && l.to !== id) });
  if (!Object.keys(pos).length) { manual = false; set({ zoom: 1, pan: { x: 0, y: 0 } }); }
}

export function moveCard(id: string, nextTo: string, side: Side): void {
  const s = state.size[id];
  if (!s) return;
  history.push(state);
  const at = place({ size: s, cards: placed().filter((c) => c.id !== id), nextTo, side, pointer: null, now: Date.now(), view: visible() });
  set({ pos: { ...state.pos, [id]: at } });
}

export function dragCard(id: string, dx: number, dy: number): void {
  const p = state.pos[id];
  if (p) set({ pos: { ...state.pos, [id]: { x: p.x + dx / state.zoom, y: p.y + dy / state.zoom } } });
}

/** A layout template the page owns. The model picks a template; it never positions anything. */
export function applyArrangement(template: Arrangement, groups: Record<string, string> = {}): void {
  const cards = placed().map((c) => ({ id: c.id, w: c.w, h: c.h, group: groups[c.id] }));
  if (!cards.length) return;
  history.push(state);
  const out = arrange(template, cards as never);
  const pos = { ...state.pos };
  for (const [id, p] of Object.entries(out.positions)) pos[id] = p;
  const zoom = Math.max(0.35, Math.min(MAX_FIT, (view.w - 64) / out.size.w, (view.h - 64) / out.size.h));
  set({ pos, zoom, pan: { x: (view.w - out.size.w * zoom) / 2, y: Math.max(24, (view.h - out.size.h * zoom) / 2) } });
}

/** Frames the cards. Cards are never shrunk until their text is too small to read: past that, the newest is shown. */
export function fitAll(): void {
  manual = false;
  const cards = placed();
  if (!cards.length || view.w < 40) return;
  const x0 = Math.min(...cards.map((c) => c.x)), y0 = Math.min(...cards.map((c) => c.y));
  const x1 = Math.max(...cards.map((c) => c.x + c.w)), y1 = Math.max(...cards.map((c) => c.y + c.h));
  const fit = Math.min(MAX_FIT, (view.w - 72) / (x1 - x0), (view.h - 72) / (y1 - y0));
  if (fit >= 0.78) return set({ zoom: fit, pan: { x: (view.w - (x1 - x0) * fit) / 2 - x0 * fit, y: (view.h - (y1 - y0) * fit) / 2 - y0 * fit } });
  const last = cards.at(-1)!;
  const zoom = Math.max(0.78, Math.min(MAX_FIT, (view.w - 32) / last.w));
  set({ zoom, pan: { x: (view.w - last.w * zoom) / 2 - last.x * zoom, y: (view.h - last.h * zoom) / 2 - last.y * zoom } });
}

export const link = (from: string, to: string, label?: string) => { history.push(state); set({ links: [...state.links.filter((l) => !(l.from === from && l.to === to)), { from, to, label }] }); };
export const panBy = (dx: number, dy: number) => { manual = true; set({ pan: { x: state.pan.x + dx, y: state.pan.y + dy } }); };

/** Zoom about a point, clamped 0.1 to 4. */
export function zoomBy(factor: number, cx: number, cy: number): void {
  manual = true;
  const zoom = Math.max(0.1, Math.min(4, state.zoom * factor));
  const k = zoom / state.zoom;
  set({ zoom, pan: { x: cx - (cx - state.pan.x) * k, y: cy - (cy - state.pan.y) * k } });
}

export function undoCanvas(): boolean {
  const before = history.pop();
  if (!before) return false;
  set(before);
  return true;
}
