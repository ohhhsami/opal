import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { clampCreature, isCreatureRef } from "@egg/schema/creature";
import { describe, expect, it } from "vitest";
import { makeMaterials } from "../src/scene/objects/materials.ts";
import { FIGURES } from "../src/scene/objects/pets/figures/index.ts";
import { MONSTERS } from "../src/scene/objects/pets/monsters/index.ts";
import { makePet } from "../src/scene/objects/pets/pet.ts";
import { SPECIES } from "../src/types.ts";

const dir = join(import.meta.dirname, "../src/scene/objects/pets/figures");
const files = readdirSync(dir).filter((f) => f.endsWith(".json"));

describe("the figures", () => {
  it("are every document in the folder, each under its own name", () => {
    expect(Object.keys(FIGURES).sort()).toEqual(files.map((f) => f.replace(".json", "")).sort());
    for (const [name, doc] of Object.entries(FIGURES)) {
      expect(doc.id).toBe(name);
      expect(isCreatureRef(name)).toBe(true);
      expect(doc.name).not.toBe("");
      expect(doc.look.style).toBe("outline");
    }
  });

  it("share no name with the ten or the Monsters", () => {
    for (const name of Object.keys(FIGURES)) {
      expect(SPECIES as readonly string[]).not.toContain(name);
      expect(Object.keys(MONSTERS)).not.toContain(name);
    }
  });

  it("are written so that the clamp changes nothing: they are the examples a hatchling learns from", () => {
    for (const f of files) expect(clampCreature(JSON.parse(readFileSync(join(dir, f), "utf8"))).fixed, f).toEqual([]);
  });

  it("are drawn as their documents ask wherever a body is made by name: with the line, and their flat parts on", () => {
    const mats = makeMaterials();
    for (const [name, doc] of Object.entries(FIGURES)) {
      const pet = makePet(name, 4, mats);
      const lines: string[] = [];
      let cards = 0;
      pet.group.traverse((o) => {
        if (o.name === "line") lines.push(o.name);
        if (o.name === "flat-card") cards += 1;
      });
      expect(lines.length, name).toBeGreaterThan(0);
      expect(cards, name).toBe(doc.look.flats.length);
      pet.tick(1, { busy: false, hover: false, still: false, pace: 0.5, walked: 1 });
    }
    // One of the ten says nothing about its look, and stays felt.
    let lined = 0;
    makePet("fox", 4, mats).group.traverse((o) => { if (o.name === "line") lined += 1; });
    expect(lined).toBe(0);
  });
});
