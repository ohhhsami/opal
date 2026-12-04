// The body of a hatchling that never chose one (plan/37-creatures.md): a figure, by its seed, and it stays put.
import { describe, expect, it } from "vitest";
import { FIGURES } from "../src/scene/objects/pets/figures/index.ts";
import { figureFor, packs, resolveCreature } from "../src/scene/objects/pets/packs.ts";
import { SPECIES } from "../src/types.ts";

const refs = packs()[0]!.creatures.filter((entry) => entry.from === "figure").map((entry) => entry.ref);
const seeds = Array.from({ length: 10000 }, (_, i) => `Egg ${i % 1000}:h_${i < 1000 ? "first" : `helper_${i}`}`);

describe("a hatchling that never chose a body", () => {
  it("is a figure, the same one every time, and never one of the ten", () => {
    for (const seed of seeds.slice(0, 300)) {
      const ref = figureFor(seed);
      expect(refs).toContain(ref);
      expect(SPECIES as readonly string[]).not.toContain(ref);
      expect(figureFor(seed)).toBe(ref);
      expect(resolveCreature(undefined, seed)).toEqual({ ref, pack: "Built-in", from: "figure", known: false, doc: FIGURES[ref] });
      // Asked for by that name it is the same body, chosen.
      expect(resolveCreature(ref, seed)).toEqual({ ref, pack: "Built-in", from: "figure", known: true, doc: FIGURES[ref] });
    }
    expect(figureFor("My egg:h_first")).toBe(figureFor("My egg:h_first"));
    expect(figureFor("")).toBe(figureFor(""));
  });

  it("spreads hatchlings over every figure, none far more than its share", () => {
    const count = new Map<string, number>();
    for (const seed of seeds) count.set(figureFor(seed), (count.get(figureFor(seed)) ?? 0) + 1);
    const share = seeds.length / refs.length;
    expect(count.size).toBe(refs.length);
    expect(Math.max(...count.values())).toBeLessThan(share * 2.2);
    expect(Math.min(...count.values())).toBeGreaterThan(share * 0.3);
    // The Chiefs of eggs with different names are not all one figure.
    expect(new Set(Array.from({ length: 60 }, (_, i) => figureFor(`Egg ${i}:h_first`))).size).toBeGreaterThan(40);
  });

  it("stays who it was when the list grows, changes order, or loses a figure it was not", () => {
    const some = refs.slice(0, 60);
    const before = seeds.map((s) => figureFor(s, some));
    // Ten figures added: only the hatchlings one of them wins change, and only to one of the new.
    const more = [...refs.slice(60, 70), ...some];
    const added = new Set(refs.slice(60, 70));
    let moved = 0;
    seeds.forEach((s, i) => { const now = figureFor(s, more); if (now !== before[i]) { moved++; expect(added.has(now)).toBe(true); } });
    expect(moved).toBeGreaterThan(0);
    expect(moved).toBeLessThan(seeds.length * (10 / 70) * 1.5);
    // The same list in another order chooses the same.
    const turned = [...some].reverse();
    seeds.slice(0, 500).forEach((s, i) => expect(figureFor(s, turned)).toBe(before[i]));
    // One taken away: only those who were it change.
    const gone = some[7]!;
    const fewer = some.filter((r) => r !== gone);
    seeds.forEach((s, i) => { if (before[i] !== gone) expect(figureFor(s, fewer)).toBe(before[i]); });
  });
});
