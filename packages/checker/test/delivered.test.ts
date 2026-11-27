import { loadDefinition, serialise } from "@egg/schema";
import { describe, expect, it } from "vitest";
import { checkComposition } from "../src/index.ts";

const readings = { id: "c_readings", name: "Readings", title: "f_name", present: "presentation", fields: [{ id: "f_name", name: "Reading", type: "text" }, { id: "f_day", name: "Date", type: "date" }] };
const { definition: def } = loadDefinition({ "egg.json": serialise({ name: "T", format: 1 }), "collections/c_readings.json": serialise(readings) });
const collection = def.collections.c_readings!;
const rules = (body: unknown) => checkComposition(body, collection, def).map((e) => e.rule);

const slides = {
  format: "presentation",
  components: [
    { id: "root", component: "Page", children: ["deck"] },
    { id: "deck", component: "Deck", children: ["s1", "s2"] },
    { id: "s1", component: "Slide", title: "The day", children: ["lead", "facts"], tone: "violet", visual: "orbit", icon: "moon" },
    { id: "lead", component: "Lead", text: "Warm and restless: room to aim at something new." },
    { id: "facts", component: "Facts", items: [{ label: "Sun", value: "Sagittarius" }, { label: "Day", value: "Yi Si, Wood Snake", tone: "green" }] },
    { id: "s2", component: "Slide", title: "What to do", children: ["points", "more"], tone: "green", image: "file_abc123" },
    { id: "points", component: "Points", items: [{ label: "Set one clear goal", icon: "target", tone: "green", text: "Say it out loud" }, { label: "Avoid arguing for its own sake", tone: "amber" }] },
    { id: "more", component: "Text", text: "Text that is content, not an explanation of the page, may stay prose here." },
  ],
};

describe("a delivered record's design", () => {
  it("passes when it is a deck of slides from the catalogue, with content in its text blocks", () => {
    expect(rules(slides)).toEqual([]);
    expect(def.collections.c_readings!.present).toBe("presentation");
  });
  it("is a presentation only as a Page holding one Deck", () => {
    expect(rules({ ...slides, components: [{ id: "root", component: "Page", children: ["lead"] }, { id: "lead", component: "Lead", text: "Short." }] })).toContain("presentation-shape");
    expect(rules({ ...slides, format: "document" })).toContain("presentation-shape");
  });
  it("keeps word budgets, the vocabulary and the shape", () => {
    const long = { ...slides, components: slides.components.map((c) => (c.id === "points" ? { ...c, items: [{ label: "This label goes on for far too many words to be a point" }] } : c)) };
    expect(rules(long)).toContain("word-budget");
    expect(rules({ ...slides, components: [...slides.components, { id: "x", component: "Marquee" }] })).toContain("known-component");
    expect(rules({ format: "story", components: [] })).toContain("design-shape");
    expect(rules({ ...slides, components: slides.components.map((c) => (c.id === "s1" ? { ...c, visual: "lava" } : c)) })).toContain("props");
  });
  it("lets a document flow past the row budget, but an action must fit", () => {
    const four = [{ label: "One" }, { label: "Two" }, { label: "Three" }, { label: "Four" }];
    const sections = Array.from({ length: 4 }, (_, i) => [{ id: `s${i}`, component: "Section", title: `Part ${i + 1}`, children: [`a${i}`, `b${i}`] }, { id: `a${i}`, component: "Points", items: four }, { id: `b${i}`, component: "Points", items: four }]).flat();
    const page = (format: string) => ({ format, components: [{ id: "root", component: "Page", children: ["s0", "s1", "s2", "s3"] }, ...sections] });
    expect(rules(page("document"))).toEqual([]);
    expect(rules(page("action"))).toContain("fits-panel");
  });
});
