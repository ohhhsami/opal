import { describe, expect, it } from "vitest";
import { CARD_GAP, HEADING, layoutSections, mentioned, PAD, placedFrames, resolveTopics, SECTION_GAP, sectionOf, topicKey } from "../src/sections.ts";

const card = (id: string, topic: string | null, w = 300, h = 160) => ({ id, topic, w, h });

describe("sections on the canvas", () => {
  it("keeps cards on one topic together and starts a new section for a new topic", () => {
    const { positions, sections } = layoutSections([card("a", "Sleep"), card("b", "Meals"), card("c", "Sleep"), card("d", "Meals")], 1400);
    expect(sections.map((s) => [s.topic, s.ids])).toEqual([["Sleep", ["a", "c"]], ["Meals", ["b", "d"]]]);
    // Side by side within a section, and the next section wholly beneath.
    expect(positions.c).toEqual({ x: positions.a!.x + 300 + CARD_GAP, y: positions.a!.y });
    expect(sections[1]!.y).toBe(sections[0]!.h + SECTION_GAP);
    expect(positions.b!.y).toBeGreaterThan(positions.a!.y + 160);
  });
  it("wraps a long section onto another row before it grows past the width", () => {
    const { positions, sections } = layoutSections([card("a", "Plan"), card("b", "Plan"), card("c", "Plan", 300, 220), card("d", "Plan")], 2 * 300 + CARD_GAP + PAD * 2);
    expect(positions.b!.y).toBe(positions.a!.y);
    expect(positions.c).toEqual({ x: positions.a!.x, y: positions.a!.y + 160 + CARD_GAP });
    expect(positions.d!.y).toBe(positions.c!.y);
    expect(sections[0]!.h).toBe(HEADING + PAD + 160 + CARD_GAP + 220 + PAD);
  });
  it("treats topics that read the same as one, and gives cards with no topic a section with no heading", () => {
    expect(topicKey("  Meal   plan ")).toBe(topicKey("meal plan"));
    const { sections } = layoutSections([card("a", null), card("b", "Meal plan"), card("c", "meal  Plan")], 1400);
    expect(sections.map((s) => [s.topic, s.ids.length])).toEqual([[null, 1], ["Meal plan", 2]]);
    // No heading means no room kept for one.
    expect(sections[0]!.h).toBe(PAD + 160 + PAD);
    expect(sectionOf(sections, "c")?.topic).toBe("Meal plan");
  });
  it("never lays two cards over each other", () => {
    const cards = Array.from({ length: 14 }, (_, i) => card(`c${i}`, ["One", "Two", "Three"][i % 3]!, 220 + (i % 4) * 60, 120 + (i % 5) * 40));
    const { positions } = layoutSections(cards, 1100);
    for (const a of cards) for (const b of cards) {
      if (a.id >= b.id) continue;
      const pa = positions[a.id]!, pb = positions[b.id]!;
      expect(pa.x < pb.x + b.w && pb.x < pa.x + a.w && pa.y < pb.y + b.h && pb.y < pa.y + a.h, `${a.id} over ${b.id}`).toBe(false);
    }
  });
});

describe("a card that names no topic", () => {
  it("joins the card it was put beside, or else the one before it", () => {
    expect(resolveTopics([{ id: "a", topic: "Sleep" }, { id: "b" }, { id: "c", topic: "Meals" }, { id: "d", nextTo: "a" }, { id: "e" }]))
      .toEqual({ a: "Sleep", b: "Sleep", c: "Meals", d: "Sleep", e: "Sleep" });
    expect(resolveTopics([{ id: "a" }, { id: "b", topic: " " }])).toEqual({ a: null, b: null });
  });
});

describe("what a piece of speech is about", () => {
  const cards = [{ id: "a", title: "Sleep schedule", topic: "Sleep" }, { id: "b", title: "Wind-down routine", topic: "Sleep" }, { id: "c", title: "Weekly meals", topic: "Meals" }];
  it("is the card whose title was said last", () => {
    expect(mentioned("Start with the sleep schedule, then look at Weekly Meals.", cards)).toBe("c");
    expect(mentioned("Your wind-down routine is the part to change first", cards)).toBe("b");
  });
  it("is a section's first card when only its topic is named", () => {
    expect(mentioned("For meals, three dinners are planned.", cards)).toBe("c");
  });
  it("is nothing when nothing on the canvas is named, and short names do not count", () => {
    expect(mentioned("I will think about that.", cards)).toBeNull();
    expect(mentioned("Here is the plan", [{ id: "x", title: "Plan", topic: null }])).toBeNull();
    expect(mentioned("asleep by eleven", cards)).toBeNull();
  });
});

describe("cards the owner placed by hand", () => {
  it("are never covered: a section that would land on one moves down past it", () => {
    const placed = { x: 0, y: 0, w: 300, h: 200 };
    const { positions, sections } = layoutSections([{ id: "a", w: 200, h: 100, topic: "Nutrition" }], 900, [placed]);
    expect(sections[0]!.y).toBe(200 + SECTION_GAP);
    expect(positions.a!.y).toBe(200 + SECTION_GAP + HEADING + PAD);
    // Something placed off to the side is not in the way.
    expect(layoutSections([{ id: "a", w: 200, h: 100, topic: "Nutrition" }], 900, [{ x: 2000, y: 0, w: 100, h: 100 }]).sections[0]!.y).toBe(0);
  });
});

describe("frames around placed cards", () => {
  it("keep a placed card's topic around it, share one frame when near, and give a far one its own", () => {
    const frames = placedFrames([
      { id: "a", x: 0, y: 100, w: 200, h: 100, topic: "Nutrition" },
      { id: "b", x: 240, y: 100, w: 200, h: 100, topic: "nutrition " },
      { id: "c", x: 2000, y: 100, w: 200, h: 100, topic: "Nutrition" },
      { id: "d", x: 0, y: 900, w: 200, h: 100, topic: null },
    ]);
    expect(frames.map((f) => f.ids)).toEqual([["a", "b"], ["c"]]);
    expect(frames[0]).toMatchObject({ topic: "Nutrition", x: -PAD, y: 100 - PAD - HEADING, w: 440 + PAD * 2, h: 100 + PAD * 2 + HEADING });
  });
});
