// The row of pages in the room: the one in front, the one at each side, and those on their way out.
// Each page keeps its own panel for as long as it is in the row, so going to the page at a side moves the row
// along by one: nothing is taken away and made again.
import type { Page, TreeNode } from "@egg/schema";
import { useEffect, useState } from "react";

export type Seat = {
  page: Page;
  slot: "focus" | "left" | "right" | "far-left" | "far-right";
  /** The side a page new to the row comes in from. */
  from?: "left" | "right";
};

/** Every page id, in the order of the tree. */
export const treeOrder = (nodes: TreeNode[]): string[] => nodes.flatMap((n) => [n.page.id, ...treeOrder(n.children)]);

type Leaving = Seat & { until: number };
type Row = { key: string; seats: Seat[]; leaving: Leaving[] };

/** A little longer than the slowest move along the row (350 ms). */
const LEAVE_MS = 420;

/**
 * `order` is every page id in the order of the tree: it says which way a move goes. `now` is the clock,
 * given so a test can hold it.
 */
export function moveRow(old: Row, seats: Seat[], order: string[], now: number): Row {
  const key = seats.map((s) => `${s.page.id}:${s.slot}`).join("|");
  const front = (row: Seat[]) => row.find((s) => s.slot === "focus")?.page.id;
  const was = front(old.seats);
  const is = front(seats);
  const dir = was && is && was !== is ? (order.indexOf(is) >= order.indexOf(was) ? 1 : -1) : 0;
  const known = new Map([...old.leaving, ...old.seats].map((s) => [s.page.id, s]));
  const next = seats.map((s): Seat => {
    const before = known.get(s.page.id);
    if (before) return { ...s, from: before.from };
    // Nothing in front before: the row unfolds together. Otherwise a new page comes in from the side the row
    // is moving from, or from its own side when the row stands still.
    if (!was) return s;
    return { ...s, from: dir > 0 ? "right" : dir < 0 ? "left" : s.slot === "left" ? "left" : s.slot === "right" ? "right" : undefined };
  });
  // With nothing in front any more, the row is gone at once.
  const here = new Set(seats.map((s) => s.page.id));
  const leaving = !is ? [] : [...old.leaving.filter((s) => s.until > now), ...old.seats.map((s) => ({ ...s, until: now + LEAVE_MS }))]
    .filter((s) => !here.has(s.page.id))
    .map((s): Leaving => ({ ...s, slot: dir > 0 ? "far-left" : dir < 0 ? "far-right" : s.slot === "left" || s.slot === "far-left" ? "far-left" : "far-right" }));
  return { key, seats: next, leaving };
}

/** The pages to draw, in the order of the tree, so a page that stays is never moved in the document. */
export function usePageRow(page: Page | null, prev: Page | undefined, next: Page | undefined, order: string[]): Seat[] {
  const seats: Seat[] = [];
  if (prev) seats.push({ page: prev, slot: "left" });
  if (page) seats.push({ page, slot: "focus" });
  if (next) seats.push({ page: next, slot: "right" });
  const key = seats.map((s) => `${s.page.id}:${s.slot}`).join("|");
  const [row, setRow] = useState<Row>(() => moveRow({ key: "", seats: [], leaving: [] }, seats, order, 0));
  let current = row;
  if (row.key !== key) {
    current = moveRow(row, seats, order, performance.now());
    setRow(current);
  }
  const until = current.leaving.reduce((m, s) => Math.max(m, s.until), 0);
  useEffect(() => {
    if (!until) return;
    const timer = setTimeout(() => setRow((r) => ({ ...r, leaving: r.leaving.filter((s) => s.until > performance.now()) })), Math.max(0, until - performance.now()) + 20);
    return () => clearTimeout(timer);
  }, [until]);
  // The page itself is read fresh each time, so an edit shows; one on its way out keeps the page it had.
  const live = new Map(seats.map((s) => [s.page.id, s.page]));
  const at = (id: string) => { const i = order.indexOf(id); return i < 0 ? order.length : i; };
  return [...current.leaving, ...current.seats].map((s) => ({ ...s, page: live.get(s.page.id) ?? s.page })).sort((a, b) => at(a.page.id) - at(b.page.id));
}
