import { describe, expect, it } from "vitest";
import { askedName, everyName, newName, sayable, topicNames } from "../src/hatchlings/names.ts";

/** The same numbers every time, from a seed. */
function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

describe("a newcomer's name", () => {
  it("is short, capitalised and sayable, and there are thousands", () => {
    const all = everyName();
    expect(all.length).toBeGreaterThan(10000);
    expect(new Set(all.map((n) => n.toLowerCase())).size).toBe(all.length);
    for (const n of all) expect(n).toMatch(/^[A-Z][a-z]{2,5}$/);
    const rng = seeded(7);
    for (let i = 0; i < 2000; i++) { const n = newName([], rng); expect(n).toMatch(/^[A-Z][a-z]{2,5}$/); expect(sayable(n)).toBe(true); }
  });

  it("is new each time, and the same for the same numbers", () => {
    const a = seeded(1), b = seeded(1), c = seeded(2);
    const first = Array.from({ length: 40 }, () => newName([], a));
    expect(Array.from({ length: 40 }, () => newName([], b))).toEqual(first);
    expect(Array.from({ length: 40 }, () => newName([], c))).not.toEqual(first);
    // Forty eggs each bringing a first helper: hardly any two share a name, where a list gave every one the same.
    expect(new Set(Array.from({ length: 40 }, (_, i) => newName([], seeded(100 + i)))).size).toBeGreaterThan(36);
    expect(new Set(Array.from({ length: 500 }, () => newName())).size).toBeGreaterThan(450);
  });

  it("is never one that is taken, whatever its case, nor a letter from one", () => {
    const first = newName([], seeded(3));
    for (const taken of [first, first.toUpperCase(), ` ${first.toLowerCase()} `]) expect(newName([taken, null, undefined], seeded(3))).not.toBe(first);
    const near = first.slice(0, -1) + (first.endsWith("a") ? "o" : "a");
    expect(newName([near], seeded(3))).not.toBe(first);
    // Chance that only ever lands on one name still finds another.
    const stuck = newName([], () => 0);
    const other = newName([stuck], () => 0);
    expect(other).not.toBe(stuck);
    expect(sayable(other)).toBe(true);
    const many: string[] = [];
    const rng = seeded(9);
    for (let i = 0; i < 300; i++) many.push(newName(many, rng));
    expect(new Set(many.map((n) => n.toLowerCase())).size).toBe(300);
  });

  it("is never rough, nor a word heard as speech", () => {
    for (const w of ["Fuko", "Shita", "Assa", "Hello", "Into", "Fix", "Open", "Data", "Kox", "ab", "Toolong", "Qu1x", "Quux"]) expect(sayable(w)).toBe(false);
    for (const w of ["Finn", "Miko", "Tavi", "Dax", "Orlo", "Brinn"]) expect(sayable(w)).toBe(true);
    const all = new Set(everyName().map((n) => n.toLowerCase()));
    for (const w of ["hello", "taken", "given", "sex", "fix", "into", "undo", "open"]) expect(all.has(w)).toBe(false);
  });

  it("compares names across three labels for one topic", () => {
    const candidates = topicNames(["Finance", "Money", "Budget"], [], () => 0);
    expect(candidates).toEqual(expect.arrayContaining(["Finello", "Monello", "Budello"]));
    expect(candidates).toHaveLength(3);
    expect(topicNames(["Finance"], [], () => 0.98)).toContain("Finneas");
    expect(topicNames(["Meal Plan"], [], () => 0.3)).toContain("Meplioso");
    expect(topicNames(["Strength Training", "Fitness", "Exercise"], [], () => 0)[0]).toBe("Fitello");
  });

  it("rerolls endings on the same stem for names already taken or close to them", () => {
    const names = topicNames(["Finance"], ["FÍN-ELLO", "Finera", "Fniio"], () => 0);
    expect(names).toHaveLength(3);
    expect(names.every((name) => name.startsWith("Fin"))).toBe(true);
    expect(names).not.toContain("Finello");
    expect(names).not.toContain("Finara");
    expect(names).not.toContain("Finio");
  });

  it("keeps a name only when the owner's own words asked for it", () => {
    expect(askedName("Biscuit", "Bring a helper for the prices and call it Biscuit.", [])).toBe("Biscuit");
    expect(askedName("Biscuit", "bring someone named biscuit", [])).toBe("Biscuit");
    expect(askedName("Pip", "Bring a helper for the prices", [])).toBeNull();
    expect(askedName("Pip", "Tidy the pipeline", [])).toBeNull();
    expect(askedName("Pip", undefined, [])).toBeNull();
    expect(askedName(null, "call it Pip", [])).toBeNull();
    expect(askedName("Pip", "call it Pip", ["pip"])).toBeNull();
  });
});
