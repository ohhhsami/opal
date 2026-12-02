// A hatchling whose file names no creature is a figure, and the same one wherever the page draws it.
import type { Definition } from "@egg/schema";
import { figureFor, packs, resolveCreature, SPECIES } from "@egg/shell";
import { describe, expect, it } from "vitest";
import { drawnAs, seedOf, speciesOf } from "../src/species.ts";
import { wispPet } from "../src/wisp/pets.ts";
import { BALLS } from "../src/wisp/shapes.ts";

const egg = (name: string, hatchlings: Record<string, { species?: string }>): Definition => ({ egg: { name }, hatchlings, creatures: {} }) as unknown as Definition;

describe("the creature a hatchling is", () => {
  it("is a figure when nothing was chosen, for the first hatchling and for helpers, the same every time", () => {
    const d = egg("Bakery", { h_first: {}, h_prices: {}, h_fox: { species: "fox" } });
    const figures = packs()[0]!.creatures.filter((c) => c.from === "figure").map((c) => c.ref);
    for (const id of ["h_first", "h_prices"]) {
      const ref = speciesOf(d, id);
      expect(figures).toContain(ref);
      expect(SPECIES as readonly string[]).not.toContain(ref);
      expect(ref).toBe(figureFor(seedOf(d, id)));
      // The rail's face, the cursor and the picker's current choice are that same figure, and the room is handed it.
      expect(drawnAs(d, id)).toBe(ref);
      expect(resolveCreature(ref, seedOf(d, id))).toMatchObject({ pack: "Egg", from: "figure", known: true });
      expect(speciesOf(egg("Bakery", { [id]: {} }), id)).toBe(ref);
      expect(wispPet(ref).look.paint.length).toBe(BALLS * 4);
    }
    // Eggs differ: thirty first hatchlings are not all one figure.
    expect(new Set(Array.from({ length: 30 }, (_, i) => speciesOf(egg(`Egg ${i}`, { h_first: {} }), "h_first"))).size).toBeGreaterThan(15);
    // A chosen creature stays the one chosen.
    expect(speciesOf(d, "h_fox")).toBe("fox");
    expect(drawnAs(d, "h_fox")).toBe("fox");
  });

  it("stands in a figure for a made creature the page does not hold yet", () => {
    const d = egg("Bakery", { h_made: { species: "own:aaaaaaaaaaaaaaaa" } });
    expect(speciesOf(d, "h_made")).toBe("own:aaaaaaaaaaaaaaaa");
    expect(drawnAs(d, "h_made")).toBe(figureFor(seedOf(d, "h_made")));
  });
});
