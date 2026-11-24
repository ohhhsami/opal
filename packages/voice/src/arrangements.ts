// The arrangement templates: layouts the page owns. Each takes measured cards and returns positions.
import type { Arrangement, CardKind } from "@egg/schema";
import { GAP, type Point, type Size } from "./placement.ts";

export type ArrangeCard = Size & {
  id: string;
  kind?: CardKind;
  /** The column, subject or lane the card belongs to, when the template has them. */
  group?: string;
};
export type Arranged = { positions: Record<string, Point>; size: Size };

const sum = (ns: number[]): number => ns.reduce((a, b) => a + b, 0);
const span = (ns: number[]): number => sum(ns) + GAP * Math.max(0, ns.length - 1);

/** Rows stacked top to bottom, each centred. */
function rows(lines: ArrangeCard[][]): Arranged {
  const used = lines.filter((line) => line.length);
  const widths = used.map((line) => span(line.map((c) => c.w)));
  const width = Math.max(0, ...widths);
  const positions: Record<string, Point> = {};
  let y = 0;
  used.forEach((line, i) => {
    let x = (width - widths[i]!) / 2;
    for (const c of line) {
      positions[c.id] = { x, y };
      x += c.w + GAP;
    }
    y += Math.max(...line.map((c) => c.h)) + GAP;
  });
  return { positions, size: { w: width, h: Math.max(0, y - GAP) } };
}

/** Columns side by side, each stacked from the top. */
function columns(stacks: ArrangeCard[][]): Arranged {
  const used = stacks.filter((stack) => stack.length);
  const positions: Record<string, Point> = {};
  let x = 0;
  let height = 0;
  for (const stack of used) {
    let y = 0;
    for (const c of stack) {
      positions[c.id] = { x, y };
      y += c.h + GAP;
    }
    height = Math.max(height, y - GAP);
    x += Math.max(...stack.map((c) => c.w)) + GAP;
  }
  return { positions, size: { w: Math.max(0, x - GAP), h: height } };
}

/** A grid: cells in the same column share an x, cells in the same row share a y. */
function grid(lines: ArrangeCard[][]): Arranged {
  const used = lines.filter((line) => line.length);
  const count = Math.max(0, ...used.map((line) => line.length));
  const widths = Array.from({ length: count }, (_, i) => Math.max(0, ...used.map((line) => line[i]?.w ?? 0)));
  const positions: Record<string, Point> = {};
  let y = 0;
  for (const line of used) {
    let x = 0;
    line.forEach((c, i) => {
      positions[c.id] = { x, y };
      x += widths[i]! + GAP;
    });
    y += Math.max(...line.map((c) => c.h)) + GAP;
  }
  return { positions, size: { w: span(widths), h: Math.max(0, y - GAP) } };
}

/** Cards by group, in first-seen order. Ungrouped cards form one group. */
function groups(cards: ArrangeCard[]): ArrangeCard[][] {
  const out = new Map<string, ArrangeCard[]>();
  for (const c of cards) out.set(c.group ?? "", [...(out.get(c.group ?? "") ?? []), c]);
  return [...out.values()];
}

const grouped = (cards: ArrangeCard[]): boolean => cards.some((c) => c.group !== undefined);

/** Cards dealt in order into `n` even stacks. */
function deal(cards: ArrangeCard[], n: number): ArrangeCard[][] {
  const per = Math.ceil(cards.length / n) || 1;
  return Array.from({ length: n }, (_, i) => cards.slice(i * per, (i + 1) * per));
}

const TEMPLATES: Record<Arrangement, (cards: ArrangeCard[]) => Arranged> = {
  /** One card. Any others go beneath it. */
  answer: (cards) => columns([cards]),
  /** Sitemap on top, a card per module, sample views, the approve choice last. */
  plan: (cards) => {
    const is = (c: ArrangeCard, ...kinds: CardKind[]) => !!c.kind && kinds.includes(c.kind);
    const samples = cards.filter((c) => is(c, "view", "table", "chart"));
    const modules = cards.filter((c) => !is(c, "diagram", "choice", "view", "table", "chart"));
    return rows([cards.filter((c) => is(c, "diagram")), modules, samples, cards.filter((c) => is(c, "choice"))]);
  },
  /** Three columns: what changes, what breaks, what needs your call. */
  impact: (cards) => columns(grouped(cards) ? groups(cards) : deal(cards, 3)),
  /** A column per subject: verdict, then points. */
  review: (cards) => columns(groups(cards)),
  /** Columns, or a two-by-two for four options. */
  compare: (cards) => {
    if (grouped(cards)) return columns(groups(cards));
    return cards.length === 4 ? grid(deal(cards, 2)) : rows([cards]);
  },
  /** A lane per group, running left to right in time. */
  timeline: (cards) => grid(groups(cards)),
  /** One question at a time: earlier ones run off to the left, the newest is last. */
  interview: (cards) => rows([cards]),
};

/** Positions for every card, from the top-left of the arrangement. The page centres it and animates. */
export function arrange(template: Arrangement, cards: ArrangeCard[]): Arranged {
  return TEMPLATES[template](cards);
}
