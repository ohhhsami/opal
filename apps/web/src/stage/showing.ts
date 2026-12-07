// What a helper wants to show the owner on the canvas. The canvas no longer opens by itself: each card a helper
// draws, or names when the canvas is shut, waits in this list behind the canvas button until the owner opens it,
// or until the view actually reached it on an open canvas (plan/18-canvas-sections.md).
import { getState, go, setState, useStore } from "../state.ts";

/** `id` is a card's, or a placeholder's while the card is still being written. `by` is the hatchling showing it. */
export type Showing = { id: string; by: string; at: number };

/** Adds a card to the list, newest first. Asking again for one already there brings it to the top. */
export function wantsToShow(id: string, by: string): void {
  setState((s) => ({ showing: [{ id, by, at: Date.now() }, ...s.showing.filter((x) => x.id !== id)].slice(0, 40) }));
}

/** The owner has seen it: the view reached it, or it was opened from the list. */
export function shown(id: string): void {
  if (getState().showing.some((x) => x.id === id)) setState((s) => ({ showing: s.showing.filter((x) => x.id !== id) }));
}

/** A card took over its placeholder: what was asked for the placeholder is asked for the card. */
export function renamed(from: string, to: string): boolean {
  if (!getState().showing.some((x) => x.id === from)) return false;
  setState((s) => ({ showing: s.showing.map((x) => (x.id === from ? { ...x, id: to } : x)) }));
  return true;
}

/** Opens the canvas at it and takes it off the list. */
export function openShowing(id: string): void {
  shown(id);
  go({ stage: "open", canvasTarget: id });
}

/** What is still there to show: a card on the canvas, or a placeholder still being written. */
export type ShowingItem = Showing & { title: string; kind?: string; drawing: boolean };
export function useShowing(): ShowingItem[] {
  const showing = useStore((s) => s.showing);
  const cards = useStore((s) => s.cards);
  const pending = useStore((s) => s.pending);
  const out: ShowingItem[] = [];
  for (const x of showing) {
    const card = cards.find((c) => c.id === x.id);
    if (card) { out.push({ ...x, title: card.content.title || card.topic || "", kind: card.kind, drawing: false }); continue; }
    const p = pending.find((c) => c.id === x.id);
    if (p) out.push({ ...x, title: p.title || p.topic || "", kind: p.kind, drawing: true });
  }
  return out;
}
