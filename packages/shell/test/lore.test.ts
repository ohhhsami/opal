// Every built-in body has a personality and a few lines of where it came from (plan/51-personality.md).
import { describe, expect, it } from "vitest";
import { bodyOf, FIGURE_LORE_REFS, LORE_REFS, loreOf, mannerLine, NO_PERSONALITY, PERSONALITIES, PERSONALITY_FAMILIES, PERSONALITY_ID, personalityFor, personalityOf, toneFor, VOICE_TONES } from "@egg/schema";
import { figureFor, packs } from "../src/scene/objects/pets/packs.ts";

const bodies = packs()[0]!.creatures;
const figures = bodies.filter((entry) => entry.from === "figure").map((entry) => entry.ref);

describe("the personalities", () => {
  it("are nine to a family and twelve habits, each with a manner and a voice", () => {
    expect(PERSONALITIES.length).toBe((PERSONALITY_FAMILIES.length - 1) * 9 + 12);
    expect(new Set(PERSONALITIES.map((p) => p.id)).size).toBe(PERSONALITIES.length);
    for (const family of PERSONALITY_FAMILIES) expect(PERSONALITIES.filter((p) => p.family === family.id).length, family.id).toBe(family.id === "habits" ? 12 : 9);
    expect(personalityOf("teasing")?.manner).toContain("just kidding");
    for (const p of PERSONALITIES) {
      expect(p.id).toMatch(PERSONALITY_ID);
      expect(p.id).not.toBe(NO_PERSONALITY);
      expect(VOICE_TONES).toContain(p.tone);
      expect(p.manner.length).toBeGreaterThan(20);
      expect(p.manner.length).toBeLessThan(200);
      expect(personalityOf(p.id)).toBe(p);
    }
  });
});

describe("the lore", () => {
  it("covers every built-in body and nothing else", () => {
    expect([...LORE_REFS].sort()).toEqual(bodies.map((entry) => entry.ref).sort());
    expect([...FIGURE_LORE_REFS].sort()).toEqual([...figures].sort());
  });

  it("gives each a personality that exists and a few lines, and uses every personality but the habits, which are only chosen", () => {
    const used = new Set<string>();
    for (const ref of LORE_REFS) {
      const lore = loreOf(ref)!;
      expect(lore, ref).toBeTruthy();
      used.add(lore.personality.id);
      expect(lore.lore.length, ref).toBeGreaterThan(80);
      expect(lore.lore.length, ref).toBeLessThan(420);
      expect(lore.lore.split(/[.!?] /).length, ref).toBeGreaterThanOrEqual(2);
    }
    expect([...used].sort()).toEqual(PERSONALITIES.filter((p) => p.family !== "habits").map((p) => p.id).sort());
    expect(loreOf("own:c_1")).toBeUndefined();
  });
});

describe("a helper's character", () => {
  it("has the body the room gives it", () => {
    for (let i = 0; i < 200; i++) expect(bodyOf({ id: `h_${i}` }, `Egg ${i % 7}`)).toBe(figureFor(`Egg ${i % 7}:h_${i}`));
    expect(bodyOf({ id: "h_a", species: "fox" }, "Egg")).toBe("fox");
  });

  it("takes the personality of its body unless one was chosen, and a voice to match", () => {
    expect(personalityFor({ id: "h_a", species: "fox" }, "fox")?.id).toBe("sly");
    expect(toneFor({ id: "h_a", species: "fox" }, "fox")).toBe("goblin");
    expect(personalityFor({ id: "h_a", species: "fox", personality: "gentle" }, "fox")?.id).toBe("gentle");
    expect(toneFor({ id: "h_a", species: "fox", personality: "gentle" }, "fox")).toBe("soft");
    expect(toneFor({ id: "h_a", species: "fox", personality: "gentle", tone: "robot" }, "fox")).toBe("robot");
    expect(personalityFor({ id: "h_a", species: "fox", personality: NO_PERSONALITY }, "fox")).toBeUndefined();
    expect(toneFor({ id: "h_a", species: "fox", personality: NO_PERSONALITY }, "fox")).toBe("cute");
    expect(personalityFor({ id: "h_a", species: "own:c_1" }, "own:c_1")).toBeUndefined();
  });

  it("talks in the owner's own words where they wrote some, under the same name and voice", () => {
    const fox = { id: "h_a", species: "fox", manner: " Talks like a tired night porter " };
    const now = personalityFor(fox, "fox")!;
    expect([now.id, now.name, now.own, now.manner]).toEqual(["sly", "Sly", true, "Talks like a tired night porter"]);
    expect(toneFor(fox, "fox")).toBe(toneFor({ id: "h_a", species: "fox" }, "fox"));
    expect(mannerLine(now)).toContain("in your owner's words: Talks like a tired night porter.");
    expect(mannerLine(now)).not.toContain("sly");
    // With none underneath, the words are one of its own.
    expect(personalityFor({ id: "h_a", species: "fox", personality: NO_PERSONALITY, manner: "Short and dry." }, "fox")).toMatchObject({ id: "own", name: "Own", own: true });
    expect(personalityFor({ id: "h_first", kind: "first", manner: "Short and dry." })?.name).toBe("Own");
    expect(toneFor({ id: "h_first", kind: "first", manner: "Short and dry." })).toBe("plain");
    expect(personalityFor({ id: "h_a", species: "fox", manner: "   " }, "fox")?.own).toBeUndefined();
  });

  it("leaves Opal with none and a plain voice, until the owner chooses", () => {
    const opal = { id: "h_first", kind: "first" };
    expect(personalityFor(opal, bodyOf(opal, "Egg"))).toBeUndefined();
    expect(toneFor(opal, bodyOf(opal, "Egg"))).toBe("plain");
    expect(mannerLine(personalityFor(opal))).toBe("");
    expect(personalityFor({ ...opal, personality: "witty" })?.id).toBe("witty");
    expect(mannerLine(personalityFor({ ...opal, personality: "witty" }))).toContain("witty");
  });
});
