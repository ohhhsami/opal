// Things the owner puts on the canvas by hand, other than lines: sticky notes, words, shapes, sections, tables, numbered badges
// and icon stickers. Each is made where it is pressed, or to the size it is dragged, and saved behind.
import { type BoardItem, newId } from "@egg/schema";
import { post } from "../api.ts";
import { getState, setState, toast } from "../state.ts";
import type { Box } from "./selection.ts";
import type { Board, Making } from "./whiteboard.ts";

const TONES = ["blue", "violet", "green", "amber", "pink", "teal", "orange", "red"] as const;

/** The size a thing takes when it is made with a click instead of a drag. */
const CLICK: Record<Making, { w: number; h: number }> = {
  note: { w: 200, h: 200 }, text: { w: 260, h: 40 }, shape: { w: 200, h: 120 }, section: { w: 880, h: 560 }, table: { w: 600, h: 132 }, badge: { w: 28, h: 28 }, sticker: { w: 72, h: 72 },
};
/** The least a dragged thing can be. Below this a drag was a slip, and it is made at its click size. */
const LEAST: Partial<Record<Making, { w: number; h: number }>> = { shape: { w: 24, h: 24 }, section: { w: 200, h: 140 }, table: { w: 300, h: 88 } };
/** Tools that make a thing by dragging out its size, as well as by a click. */
export const sized = (tool: Making) => tool === "shape" || tool === "section" || tool === "table";

/** The next badge number: one more than the highest on the canvas. */
export const nextBadge = (items: readonly BoardItem[]) => Math.max(0, ...items.filter((i) => i.kind === "badge").map((i) => i.n ?? 0)) + 1;
const top = (items: readonly BoardItem[]) => Math.max(0, ...items.map((i) => i.z ?? 0));

/** One thing, as the tool makes it: centred on a click, or filling a dragged box. */
export function make(tool: Making, board: Board, at: { x: number; y: number }, drag: Box | null): BoardItem {
  const items = getState().items;
  const least = LEAST[tool];
  const dragged = drag && least && drag.w >= least.w && drag.h >= least.h ? drag : null;
  const size = dragged ?? CLICK[tool];
  const box = dragged ?? { x: at.x - (tool === "text" ? 0 : size.w / 2), y: at.y - (tool === "text" ? size.h / 2 : size.h / 2), ...size };
  const base = { id: newId("card").replace("card_", "bi_"), x: Math.round(box.x), y: Math.round(box.y), w: Math.round(box.w), h: Math.round(box.h), colour: board.colour, z: top(items) + 1 };
  switch (tool) {
    // A note with no colour chosen is the yellow of a sticky note.
    case "note": return { ...base, kind: "note", text: "", colour: board.colour === "ink" ? "yellow" : board.colour };
    case "text": return { ...base, kind: "text", text: "", size: board.style.size };
    case "shape": return { ...base, kind: "shape", shape: board.style.shape, fill: board.style.fill, size: board.style.size, text: "", ...(board.style.stroke !== "solid" ? { stroke: board.style.stroke } : {}) };
    // With no colour chosen, each new section takes the next tone, so two neighbours never look alike.
    case "section": return { ...base, kind: "section", text: "", z: 0, colour: board.colour === "ink" ? TONES[items.filter((i) => i.kind === "section").length % TONES.length]! : board.colour };
    case "table": {
      const cols = dragged ? Math.max(2, Math.min(12, Math.round(box.w / 150))) : 4, rows = dragged ? Math.max(2, Math.min(40, Math.round(box.h / 44))) : 3;
      return { ...base, kind: "table", cells: Array.from({ length: rows }, () => Array.from({ length: cols }, () => "")), w: dragged ? base.w : cols * 150, h: rows * 44 };
    }
    case "badge": return { ...base, kind: "badge", n: nextBadge(items) };
    case "sticker": return { ...base, kind: "sticker", icon: board.style.icon };
  }
}

/** What is being typed into: a thing just made opens for typing at once, and so does one double-clicked. */
let typing: { id: string; cell?: [number, number] } | null = null;
const typers = new Set<() => void>();
export const editing = () => typing;
export const onEditing = (l: () => void) => { typers.add(l); return () => typers.delete(l); };
export const edit = (id: string | null, cell?: [number, number]) => { typing = id ? { id, cell } : null; for (const l of typers) l(); };

export function saveItems(next: BoardItem[]): void {
  if (!next.length) return;
  const byId = new Map(next.map((i) => [i.id, i]));
  setState((s) => ({ items: [...s.items.filter((i) => !byId.has(i.id)), ...next] }));
  for (const item of next) void post("/api/items", { item }).catch((e: Error) => toast(e.message));
}
export const saveItem = (id: string, patch: Partial<BoardItem>) => { const now = getState().items.find((i) => i.id === id); if (now) saveItems([{ ...now, ...patch } as BoardItem]); };

export function removeItems(ids: string[]): void {
  if (!ids.length) return;
  const gone = new Set(ids);
  setState((s) => ({ items: s.items.filter((i) => !gone.has(i.id)) }));
  void post("/api/items/remove", { ids }).catch((e: Error) => toast(e.message));
}

/** Makes a thing and opens it for typing when it holds words. */
export function place(tool: Making, board: Board, at: { x: number; y: number }, drag: Box | null): BoardItem {
  const item = make(tool, board, at, drag);
  saveItems([item]);
  if (item.kind === "note" || item.kind === "text" || item.kind === "shape") edit(item.id);
  if (item.kind === "table") edit(item.id, [0, 0]);
  return item;
}

/** Keeps what was typed. A text or a note left empty goes; a badge left as its number keeps counting. */
export function leaveText(id: string, typed: string): void {
  const item = getState().items.find((i) => i.id === id);
  if (!item) return;
  if ((item.kind === "text" || item.kind === "note") && !typed.trim()) return removeItems([id]);
  const text = item.kind === "badge" ? (typed.trim() === String(item.n) ? "" : typed.trim().slice(0, 3)) : typed.slice(0, 2000);
  if ((item.text ?? "") !== text) saveItem(id, { text });
}

/** A table grows by a row at the bottom or a column at the right, and shrinks by its last. */
export function reshape(id: string, what: "row+" | "col+" | "row-" | "col-"): void {
  const t = getState().items.find((i) => i.id === id);
  const cells = t?.cells;
  if (!t || !cells?.length) return;
  const cols = cells[0]!.length, colW = t.w / cols, rowH = t.h / cells.length;
  let next = cells.map((r) => [...r]);
  if (what === "row+" && cells.length < 40) next.push(Array.from({ length: cols }, () => ""));
  if (what === "row-" && cells.length > 1) next = next.slice(0, -1);
  if (what === "col+" && cols < 12) next = next.map((r) => [...r, ""]);
  if (what === "col-" && cols > 1) next = next.map((r) => r.slice(0, -1));
  saveItem(id, { cells: next, w: Math.round(colW * next[0]!.length), h: Math.round(rowH * next.length) });
}

const centreIn = (b: Box, x: number, y: number) => x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h;

/** What a section carries when it moves: everything whose centre is inside it. */
export function carried(section: BoardItem, things: { id: string; box: Box }[]): string[] {
  return things.filter((t) => t.id !== section.id && centreIn(section, t.box.x + t.box.w / 2, t.box.y + t.box.h / 2)).map((t) => t.id);
}
