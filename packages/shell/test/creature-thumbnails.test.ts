import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { clampCreature, creatureThumbnailOf } from "@egg/schema/creature";
import { expect, it } from "vitest";
import versions from "../src/creature-thumbnails.json" with { type: "json" };
import { packs } from "../src/scene/objects/pets/packs.ts";

const dir = join(import.meta.dirname, "../../../apps/web/public/creature-thumbnails");

it("ships a small, versioned PNG for every built-in body", () => {
  const refs = packs()[0]!.creatures.map((body) => body.ref);
  expect(readdirSync(dir).filter((file) => file.endsWith(".png")).sort()).toEqual(refs.map((ref) => `${ref}.png`).sort());
  const baked = Object.fromEntries(refs.map((ref) => {
    const png = readFileSync(join(dir, `${ref}.png`));
    const url = `data:image/png;base64,${png.toString("base64")}`;
    expect(creatureThumbnailOf(url), ref).toBe(url);
    return [ref, createHash("sha256").update(png).digest("hex").slice(0, 12)];
  }));
  expect(baked).toEqual(versions);
});

it("keeps a custom PNG through the document clamp", () => {
  const thumbnail = `data:image/png;base64,${readFileSync(join(dir, "fox.png")).toString("base64")}`;
  const legacy = clampCreature({}).doc;
  expect(legacy).not.toHaveProperty("thumbnail");
  expect(clampCreature({ ...legacy, thumbnail })).toEqual({ doc: { ...legacy, thumbnail }, fixed: [] });
  const broken = thumbnail.slice(0, 52) + "==";
  expect(clampCreature({ ...legacy, thumbnail: broken }).doc).not.toHaveProperty("thumbnail");
});
