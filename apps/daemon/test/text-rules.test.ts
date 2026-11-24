import { checkDefinition } from "@egg/checker";
import { cardProblem, emojiIn, hasEmoji, stripEmoji } from "@egg/schema";
import { toCard } from "@egg/voice";
import { describe, expect, it } from "vitest";
import { newEgg, orders } from "./fixture.ts";

const wall = "Nutrition: For one week, notice your usual meals without judging them. Then aim to add a fruit or vegetable to one meal each day, include a protein source, and choose water often. Avoid strict dieting or trying to change everything at once.";

describe("no emoji", () => {
  it("is found and removed wherever it hides", () => {
    expect(hasEmoji("Take the stairs")).toBe(false);
    expect(hasEmoji("\u{1FA9C} Take the stairs")).toBe(true);
    expect(stripEmoji("\u{1F3C3} Exercise")).toBe("Exercise");
    expect(emojiIn([{ op: "record.create", data: { f_name: "Walk \u{1F6B6}" } }])).toBe(true);
  });
  it("is refused in names a hatchling gives, but old names are left alone", async () => {
    const egg = await newEgg(true);
    const def = structuredClone(egg.definition);
    const c = Object.values(def.collections)[0]!;
    c.name = `${c.name} \u{1F4E6}`;
    expect(checkDefinition(def, { author: "hatchling", base: egg.definition }).some((e) => e.rule === "no-emoji")).toBe(true);
    // The same name, when it was already there, is the user's.
    expect(checkDefinition(def, { author: "hatchling", base: def }).some((e) => e.rule === "no-emoji")).toBe(false);
    expect(checkDefinition(def, { author: "user" }).some((e) => e.rule === "no-emoji")).toBe(false);
    void orders;
  });
});

describe("a card is read at a glance", () => {
  it("sends a wall of text back to be broken into points", () => {
    expect(cardProblem("note", { text: wall })).toContain("items");
    expect(() => toCard({ kind: "note", content: { title: "A gentle start", text: wall } })).toThrow(/Too much text/);
  });
  it("accepts a short lead with points", () => {
    const card = toCard({ kind: "note", content: { title: "A gentle start", text: "Two small habits to begin with.", items: [
      { icon: "utensils", tone: "green", label: "One more vegetable a day", text: null },
      { icon: "activity", tone: "blue", label: "Walk 10 minutes", text: "Three days this week" },
    ] } });
    expect(card.content.items).toEqual([
      { icon: "utensils", tone: "green", label: "One more vegetable a day" },
      { icon: "activity", tone: "blue", label: "Walk 10 minutes", text: "Three days this week" },
    ]);
    expect(cardProblem("note", card.content)).toBeNull();
  });
  it("refuses emoji on a card", () => {
    expect(cardProblem("note", { text: "Well done \u{1F389}" })).toContain("No emoji");
    expect(cardProblem("chart", { title: "By status" })).toBeNull();
  });
});
