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
      // A bare figure draws no solid, so it may have no line at all: a flock of birds is lined by nothing.
      if (!doc.look.bare) expect(lines.length, name).toBeGreaterThan(0);
      expect(cards, name).toBe(doc.look.flats.length);
      let swarms = 0;
      pet.group.traverse((o) => { if (o.name === "flat-swarm") swarms += 1; });
      expect(swarms, name).toBe(doc.look.swarms?.length ?? 0);
      let hair = 0;
      pet.group.traverse((o) => { if (o.name === "hair") hair += 1; });
      expect(hair, name).toBe(doc.look.hair?.length ?? 0);
      let blobs = 0;
      pet.group.traverse((o) => { if (o.name === "blob") blobs += 1; });
      expect(blobs, name).toBe(doc.look.blobs?.length ?? 0);
      pet.tick(1, { busy: false, hover: false, still: false, pace: 0.5, walked: 1 });
    }
    // One of the ten says nothing about its look, and stays felt.
    let lined = 0;
    makePet("fox", 4, mats).group.traverse((o) => { if (o.name === "line") lined += 1; });
    expect(lined).toBe(0);
    // Sculpting every figure takes a few seconds, more as the list grows.
  }, 30_000);

  it("are many, and of every kind: billboards, sprites, swarms, voxels, tumbling parts, hair, blobs and letters among them", () => {
    const docs = Object.values(FIGURES);
    expect(docs.length).toBeGreaterThanOrEqual(99);
    const has = (test: (d: (typeof docs)[number]) => boolean) => docs.filter(test).length;
    expect(has((d) => (d.look.swarms ?? []).some((s) => s.kind === "orbit"))).toBeGreaterThanOrEqual(3);
    expect(has((d) => (d.look.swarms ?? []).some((s) => s.kind === "flock"))).toBeGreaterThanOrEqual(2);
    expect(has((d) => (d.look.swarms ?? []).some((s) => s.kind === "rise" || s.kind === "drift"))).toBeGreaterThanOrEqual(4);
    expect(has((d) => d.look.flats.some((f) => f.shape === "voxels"))).toBeGreaterThanOrEqual(5);
    expect(has((d) => d.look.flats.some((f) => !!f.frames))).toBeGreaterThanOrEqual(5);
    expect(has((d) => d.look.flats.some((f) => f.facing === "upright"))).toBeGreaterThanOrEqual(5);
    expect(has((d) => d.look.flats.some((f) => !!f.tumble))).toBeGreaterThanOrEqual(3);
    expect(has((d) => (d.look.hair ?? []).length > 0)).toBeGreaterThanOrEqual(8);
    expect(has((d) => (d.look.hair ?? []).some((h) => h.length >= 1))).toBeGreaterThanOrEqual(1);
    expect(has((d) => (d.look.blobs ?? []).length > 0)).toBeGreaterThanOrEqual(5);
    // Letters: on a solid body, as a whole figure, in pictures shown in turn, and as a swarm.
    const lettered = (d: (typeof docs)[number]) => d.look.flats.some((f) => f.shape === "text");
    expect(has(lettered)).toBeGreaterThanOrEqual(8);
    expect(has((d) => lettered(d) && !d.look.bare)).toBeGreaterThanOrEqual(3);
    expect(has((d) => d.look.flats.some((f) => f.shape === "text" && !!f.frames))).toBeGreaterThanOrEqual(5);
    expect(has((d) => (d.look.swarms ?? []).some((s) => s.shape === "text"))).toBeGreaterThanOrEqual(2);
  });
});
