// The owner's own hand on the canvas: drawing and erasing. Lines are kept in the canvas's
// own coordinates, so they stay with the cards when the view is panned or zoomed.
import { type BoardShape, type InkColour, type InkStroke, newId } from "@egg/schema";
import { useSyncExternalStore } from "react";
import { post } from "../api.ts";
import { getState, setState, toast } from "../state.ts";

export type Tool = "move" | "pen" | "marker" | "arrow" | "erase" | "note" | "text" | "shape" | "section" | "table" | "badge" | "sticker";
/** How the next thing made with a tool looks. Changing what is picked never changes this. */
export type Style = { size: "s" | "m" | "l" | "xl"; shape: BoardShape; fill: "tint" | "solid" | "none"; stroke: "solid" | "dashed" | "dotted"; width: number; dash: "solid" | "dashed" | "dotted"; heads: "end" | "both" | "none"; icon: string };
export type Board = { tool: Tool; colour: InkColour; style: Style };

/** The tools that make a thing where you press, rather than draw a line. */
export const MAKES = ["note", "text", "shape", "section", "table", "badge", "sticker"] as const;
export type Making = (typeof MAKES)[number];
export const makes = (tool: Tool): tool is Making => (MAKES as readonly string[]).includes(tool);

const KEPT = "egg.board.style";
const kept = (): Partial<Pick<Board, "colour" | "style">> => { try { return JSON.parse(localStorage.getItem(KEPT) ?? "{}") ?? {}; } catch { return {}; } };
const STYLE: Style = { size: "m", shape: "rect", fill: "tint", stroke: "solid", width: 3, dash: "solid", heads: "end", icon: "star" };
let board: Board = { tool: "move", colour: kept().colour ?? "ink", style: { ...STYLE, ...kept().style } };
const listeners = new Set<() => void>();
export const useBoard = (): Board => useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l); }, () => board);
/** Picks a tool or a style for what comes next. The style is remembered on this device. */
export const setBoard = (patch: Partial<Omit<Board, "style">> & { style?: Partial<Style> }) => {
  board = { ...board, ...patch, style: { ...board.style, ...patch.style } };
  try { localStorage.setItem(KEPT, JSON.stringify({ colour: board.colour, style: board.style })); } catch { /* private mode keeps it for the session */ }
  for (const l of listeners) l();
};

/** How wide each drawing tool is, on the canvas at life size. The pen and the arrow take the chosen width. */
export const WIDTH: Record<"pen" | "marker" | "arrow", number> = { pen: 3, marker: 18, arrow: 3 };
export const WIDTHS = [2, 3, 5, 8, 12] as const;
export type Drawing = keyof typeof WIDTH;
export const draws = (tool: Tool): tool is Drawing => tool in WIDTH;
export const widthOf = (tool: Drawing): number => (tool === "marker" ? WIDTH.marker : board.style.width);

/** An arrow: a straight line from the first point to the last, with an open head at its end, at both ends, or at neither. */
export function arrowPath(p: readonly number[], width: number, heads?: "none" | "both" | "end"): string {
  const x1 = p[0]!, y1 = p[1]!, x2 = p.at(-2)!, y2 = p.at(-1)!;
  const a = Math.atan2(y2 - y1, x2 - x1), head = 9 + width * 2.5, spread = 0.45;
  const wing = (x: number, y: number, to: number, s: number) => `${(x - head * Math.cos(to + s)).toFixed(1)} ${(y - head * Math.sin(to + s)).toFixed(1)}`;
  const at = (x: number, y: number, to: number) => `M${wing(x, y, to, spread)}L${x} ${y}L${wing(x, y, to, -spread)}`;
  return `M${x1} ${y1}L${x2} ${y2}${heads === "none" ? "" : at(x2, y2, a)}${heads === "both" ? at(x1, y1, a + Math.PI) : ""}`;
}
export const strokePath = (k: Pick<InkStroke, "points" | "width" | "arrow" | "heads">): string => (k.arrow ? arrowPath(k.points, k.width, k.heads) : pathOf(k.points));
/** The gaps of a broken line, sized to its width. Dots are round because every line's ends are. */
export const dashOf = (k: { width: number; dash?: "dashed" | "dotted" | "solid" }): string | undefined => (k.dash === "dashed" ? `${k.width * 3} ${k.width * 2.6}` : k.dash === "dotted" ? `0.1 ${k.width * 2.2}` : undefined);

/** Lines this device drew, newest last, so the last one can be taken back. */
const mine: string[] = [];

/** A smooth path through the points: a curve through the midpoints, so a hand-drawn line has no corners. */
export function pathOf(p: readonly number[]): string {
  if (p.length < 4) return p.length >= 2 ? `M${p[0]} ${p[1]}l0.01 0` : "";
  let d = `M${p[0]} ${p[1]}`;
  for (let i = 2; i < p.length - 2; i += 2) {
    const mx = (p[i]! + p[i + 2]!) / 2, my = (p[i + 1]! + p[i + 3]!) / 2;
    d += `Q${p[i]} ${p[i + 1]} ${mx.toFixed(1)} ${my.toFixed(1)}`;
  }
  return `${d}L${p.at(-2)} ${p.at(-1)}`;
}

/** Drops points closer than a pixel or so to the last kept one: the line looks the same and weighs far less. */
export function thin(p: readonly number[], min = 1.2): number[] {
  const out = p.slice(0, 2);
  for (let i = 2; i < p.length; i += 2) {
    const dx = p[i]! - out.at(-2)!, dy = p[i + 1]! - out.at(-1)!;
    if (dx * dx + dy * dy >= min * min || i === p.length - 2) out.push(p[i]!, p[i + 1]!);
  }
  return out;
}

/** Distance from a point to the segment a–b. */
function toSegment(x: number, y: number, ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax, dy = by - ay, len = dx * dx + dy * dy;
  const t = len ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / len)) : 0;
  return Math.hypot(x - (ax + t * dx), y - (ay + t * dy));
}

/** The lines that pass within reach of a point. */
export function strokesNear(strokes: readonly InkStroke[], x: number, y: number, reach: number): string[] {
  return strokes.filter((s) => {
    const p = s.points, r = reach + s.width / 2;
    if (p.length === 2) return Math.hypot(x - p[0]!, y - p[1]!) <= r;
    for (let i = 0; i < p.length - 2; i += 2) if (toSegment(x, y, p[i]!, p[i + 1]!, p[i + 2]!, p[i + 3]!) <= r) return true;
    return false;
  }).map((s) => s.id);
}

/** The box around every line, or null when nothing is drawn. */
export function inkBounds(strokes: readonly InkStroke[]): { x: number; y: number; w: number; h: number } | null {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const s of strokes) for (let i = 0; i < s.points.length; i += 2) {
    const x = s.points[i]!, y = s.points[i + 1]!, r = s.width / 2;
    x0 = Math.min(x0, x - r); y0 = Math.min(y0, y - r); x1 = Math.max(x1, x + r); y1 = Math.max(y1, y + r);
  }
  return x0 === Infinity ? null : { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

/** Keeps a finished line. It is shown at once and saved behind. */
export function keepStroke(points: number[], tool: Drawing, colour: InkColour): void {
  // An arrow keeps its two ends. One shorter than a flick is a slip, not an arrow.
  if (tool === "arrow" && Math.hypot(points.at(-2)! - points[0]!, points.at(-1)! - points[1]!) < 12) return;
  const { dash, heads } = board.style;
  const stroke: InkStroke = { id: newId("card").replace("card_", "ink_"), colour, width: widthOf(tool), points: tool === "arrow" ? [points[0]!, points[1]!, points.at(-2)!, points.at(-1)!] : thin(points), ...(tool === "arrow" ? { arrow: true, ...(heads !== "end" ? { heads } : {}) } : {}), ...(dash !== "solid" && tool !== "marker" ? { dash } : {}) };
  mine.push(stroke.id);
  setState((s) => ({ ink: [...s.ink, stroke] }));
  void post("/api/ink", { stroke }).catch((e: Error) => { toast(e.message); setState((s) => ({ ink: s.ink.filter((k) => k.id !== stroke.id) })); });
}

export function eraseStrokes(ids: string[]): void {
  if (!ids.length) return;
  const gone = new Set(ids);
  setState((s) => ({ ink: s.ink.filter((k) => !gone.has(k.id)) }));
  void post("/api/ink/remove", { ids }).catch((e: Error) => toast(e.message));
}

/** Takes back the last line drawn here that is still there. */
export function undoStroke(): boolean {
  const there = new Set(getState().ink.map((k) => k.id));
  while (mine.length) { const id = mine.pop()!; if (there.has(id)) { eraseStrokes([id]); return true; } }
  return false;
}
export const canUndoStroke = (ink: readonly InkStroke[]) => mine.some((id) => ink.some((k) => k.id === id));

/** Keeps the place the owner dragged a card to. */
export function keepPlace(id: string, at: { x: number; y: number }): void {
  const card = getState().cards.find((c) => c.id === id);
  if (!card || (card.at?.x === at.x && card.at?.y === at.y)) return;
  const next = { ...card, at };
  setState((s) => ({ cards: s.cards.map((c) => (c.id === id ? next : c)) }));
  void post("/api/cards", { card: next }).catch((e: Error) => toast(e.message));
}
