import { describe, expect, it } from "vitest";
import { ARRANGEMENTS } from "@egg/schema";
import { arrange, type ArrangeCard } from "../src/arrangements.ts";
import { GAP, STEP, overlaps, place, placeBeside, revealPan, type PlacedCard, type Rect } from "../src/placement.ts";

const view: Rect = { x: 0, y: 0, w: 1200, h: 800 };
const size = { w: 240, h: 160 };
const anyOverlap = (rects: Rect[]) => rects.some((a, i) => rects.some((b, j) => i < j && overlaps(a, b)));

describe("placement", () => {
  it("puts a card beside its anchor with a 56 px gap", () => {
    const anchor: PlacedCard = { id: "a", x: 100, y: 100, w: 300, h: 200 };
    expect(place({ size, cards: [anchor], nextTo: "a", now: 0, view })).toEqual({ x: 100 + 300 + GAP, y: 100 });
    expect(place({ size, cards: [anchor], nextTo: "a", side: "left", now: 0, view })).toEqual({ x: 100 - GAP - size.w, y: 100 });
    expect(place({ size, cards: [anchor], nextTo: "a", side: "below", now: 0, view })).toEqual({ x: 100, y: 300 + GAP });
    expect(place({ size, cards: [anchor], nextTo: "a", side: "above", now: 0, view })).toEqual({ x: 100, y: 100 - GAP - size.h });
  });

  it("steps 48 px until nothing overlaps", () => {
    const anchor: PlacedCard = { id: "a", x: 0, y: 0, w: 300, h: 200 };
    const taken: PlacedCard = { id: "b", x: 356, y: 0, w: 240, h: 160 };
    const at = placeBeside(size, anchor, "right", [taken]);
    expect(at.x).toBe(356);
    expect(at.y % STEP).toBe(0);
    expect(at.y).toBe(192);
    expect(overlaps({ ...at, ...size }, taken)).toBe(false);
  });

  it("stacks many cards beside one anchor without overlap", () => {
    const cards: PlacedCard[] = [{ id: "a", x: 0, y: 0, w: 300, h: 200 }];
    for (let i = 0; i < 12; i++) cards.push({ id: `n${i}`, ...size, ...place({ size, cards, nextTo: "a", side: i % 2 ? "right" : "below", now: 0, view }) });
    expect(anyOverlap(cards)).toBe(false);
  });

  it("uses a fresh pointer, else the centre of the view", () => {
    const pointer = { x: 900, y: 200, at: 1000 };
    expect(place({ size, cards: [], pointer, now: 2000, view })).toEqual({ x: 900 - 120, y: 200 - 80 });
    expect(place({ size, cards: [], pointer, now: 2501, view })).toEqual({ x: 600 - 120, y: 400 - 80 });
    expect(place({ size, cards: [], nextTo: "missing", now: 0, view })).toEqual({ x: 480, y: 320 });
  });

  it("searches outward in rings and never overlaps", () => {
    const cards: PlacedCard[] = [];
    for (let i = 0; i < 30; i++) cards.push({ id: `c${i}`, w: 200 + (i % 3) * 60, h: 120 + (i % 4) * 40, ...place({ size: { w: 200 + (i % 3) * 60, h: 120 + (i % 4) * 40 }, cards, now: 0, view }) });
    expect(anyOverlap(cards)).toBe(false);
    const d = (c: Rect) => Math.hypot(c.x + c.w / 2 - 600, c.y + c.h / 2 - 400);
    expect(d(cards[0]!)).toBe(0);
    expect(d(cards[1]!)).toBeLessThan(d(cards[29]!));
  });

  it("pans only as far as needed to show a card", () => {
    expect(revealPan(view, { x: 100, y: 100, ...size })).toEqual({ x: 0, y: 0 });
    expect(revealPan(view, { x: 1100, y: 100, ...size })).toEqual({ x: 1100 + 240 + 24 - 1200, y: 0 });
    expect(revealPan(view, { x: -50, y: 900, ...size })).toEqual({ x: -74, y: 900 + 160 + 24 - 800 });
  });
});

describe("arrangements", () => {
  const card = (id: string, extra: Partial<ArrangeCard> = {}): ArrangeCard => ({ id, w: 240, h: 160, ...extra });
  const rects = (cards: ArrangeCard[], positions: Record<string, { x: number; y: number }>) => cards.map((c) => ({ ...positions[c.id]!, w: c.w, h: c.h }));

  it("places every card without overlap, inside the reported size, for every template", () => {
    const cards = [
      card("d", { kind: "diagram", w: 600, h: 300, group: "a" }),
      card("m1", { kind: "note", group: "a" }),
      card("m2", { kind: "note", group: "b", h: 220 }),
      card("v1", { kind: "view", w: 420, group: "b" }),
      card("t1", { kind: "table", group: "c" }),
      card("q", { kind: "choice", w: 320, h: 120, group: "c" }),
    ];
    for (const template of ARRANGEMENTS) {
      const { positions, size: total } = arrange(template, cards);
      const placed = rects(cards, positions);
      expect(Object.keys(positions).sort(), template).toEqual(cards.map((c) => c.id).sort());
      expect(anyOverlap(placed), template).toBe(false);
      for (const r of placed) {
        expect(r.x).toBeGreaterThanOrEqual(0);
        expect(r.y).toBeGreaterThanOrEqual(0);
        expect(r.x + r.w).toBeLessThanOrEqual(total.w);
        expect(r.y + r.h).toBeLessThanOrEqual(total.h);
      }
    }
  });

  it("plan: sitemap, then modules, then samples, then the choice", () => {
    const cards = [card("q", { kind: "choice" }), card("v", { kind: "view" }), card("m", { kind: "note" }), card("d", { kind: "diagram" })];
    const { positions: p } = arrange("plan", cards);
    expect(p.d!.y).toBeLessThan(p.m!.y);
    expect(p.m!.y).toBeLessThan(p.v!.y);
    expect(p.v!.y).toBeLessThan(p.q!.y);
  });

  it("impact: three columns", () => {
    const cards = ["a", "b", "c", "d", "e", "f"].map((id) => card(id));
    const { positions: p } = arrange("impact", cards);
    expect(new Set(Object.values(p).map((at) => at.x)).size).toBe(3);
    expect(p.b!.x).toBe(p.a!.x);
    expect(p.b!.y).toBe(160 + GAP);
  });

  it("compare: a two-by-two for four options, else columns", () => {
    const four = ["a", "b", "c", "d"].map((id) => card(id));
    const { positions: p } = arrange("compare", four);
    expect([p.a, p.b, p.c, p.d]).toEqual([{ x: 0, y: 0 }, { x: 296, y: 0 }, { x: 0, y: 216 }, { x: 296, y: 216 }]);
    const three = arrange("compare", four.slice(0, 3)).positions;
    expect(new Set(Object.values(three).map((at) => at.y)).size).toBe(1);
  });

  it("timeline: a lane per group, steps aligned across lanes", () => {
    const cards = [card("a1", { group: "a", w: 400 }), card("a2", { group: "a" }), card("b1", { group: "b" }), card("b2", { group: "b" })];
    const { positions: p } = arrange("timeline", cards);
    expect(p.a1!.y).toBe(p.a2!.y);
    expect(p.b1!.y).toBeGreaterThan(p.a1!.y);
    expect(p.b2!.x).toBe(p.a2!.x);
  });
});

describe("flowing across a wide canvas", () => {
  it("fills a row before starting the next", async () => {
    const { place: put } = await import("../src/placement.ts");
    const view = { x: 0, y: 0, w: 1400, h: 700 };
    const size = { w: 400, h: 260 };
    const cards: { id: string; x: number; y: number; w: number; h: number }[] = [];
    for (let i = 0; i < 5; i++) cards.push({ id: `c${i}`, ...size, ...put({ size, cards, now: 0, view }) });
    // Three fit across 1400, so the fourth starts a new row under the first.
    expect(cards[1]!.y).toBe(cards[0]!.y);
    expect(cards[2]!.y).toBe(cards[0]!.y);
    expect(cards[2]!.x).toBeGreaterThan(cards[1]!.x);
    expect(cards[3]!.x).toBe(cards[0]!.x);
    expect(cards[3]!.y).toBeGreaterThan(cards[0]!.y + size.h);
    expect(cards[4]!.y).toBe(cards[3]!.y);
  });
});
