import { emptyDefinition, type Definition, type Hatchling } from "@egg/schema";
import { describe, expect, it } from "vitest";
import { floorOf, named } from "../src/stage/floor.ts";

const h = (id: string, kind: string, name: string | null) => ({ id, kind, name }) as unknown as Hatchling;
const definition: Definition = { ...emptyDefinition(), hatchlings: { h_first: h("h_first", "first", "Momo"), h_pip: h("h_pip", "analyst", "Pip"), h_tidy: h("h_tidy", "tidier", null), h_juniper: h("h_juniper", "researcher", "Juniper") } };
const who = (text: string) => named(text, definition);

describe("calling a hatchling by name", () => {
  it("switches on the name alone", () => {
    expect(who("Pip")).toEqual({ hatchling: "h_pip", rest: "" });
    expect(who("Pip.")).toEqual({ hatchling: "h_pip", rest: "" });
    expect(who("Hey Pip, go ahead")).toEqual({ hatchling: "h_pip", rest: "" });
    expect(who("Switch to Juniper")).toEqual({ hatchling: "h_juniper", rest: "" });
    expect(who("OK, back to Momo please")).toEqual({ hatchling: "h_first", rest: "" });
    expect(who("Let me talk to Pip.")).toEqual({ hatchling: "h_pip", rest: "" });
  });
  it("passes on what was said after the name", () => {
    expect(who("Pip, what did you find?")).toEqual({ hatchling: "h_pip", rest: "what did you find?" });
    expect(who("Pip what did you find")).toEqual({ hatchling: "h_pip", rest: "what did you find" });
    expect(who("Ask Juniper where the report is")).toEqual({ hatchling: "h_juniper", rest: "where the report is" });
  });
  it("forgives a given name heard a letter off, when the call is plain", () => {
    expect(who("Junipar, go on")).toEqual({ hatchling: "h_juniper", rest: "" });
    expect(who("Switch to Junipar")).toEqual({ hatchling: "h_juniper", rest: "" });
    expect(who("Junipar berries are blue")).toBeNull();
  });
  it("needs a plain call for a hatchling known only by its kind", () => {
    expect(who("Tidier, what is left?")).toEqual({ hatchling: "h_tidy", rest: "what is left?" });
    expect(who("Talk to tidier")).toEqual({ hatchling: "h_tidy", rest: "" });
    expect(who("Tidier rooms make me happy")).toBeNull();
  });
  it("leaves ordinary turns alone", () => {
    expect(who("Add a page for my sleep")).toBeNull();
    expect(who("What did Pip find?")).toBeNull();
    expect(who("Go to the orders page")).toBeNull();
  });
});

describe("who has the floor", () => {
  it("is the one the line talks to", () => {
    expect(floorOf({ to: null, talk: null }, definition)).toBe("h_first");
    expect(floorOf({ to: "h_pip", talk: null }, definition)).toBe("h_pip");
    expect(floorOf({ to: "h_gone", talk: null }, definition)).toBe("h_first");
    expect(floorOf({ to: null, talk: "g_1" }, definition)).toBeNull();
  });
});
