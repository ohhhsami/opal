import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { clampCreature, creatureThumbnailOf } from "@egg/schema/creature";
import { expect, it } from "vitest";
import versions from "../src/creature-thumbnails.json" with { type: "json" };
import { eggCreatureThumbnail } from "../src/picker-portraits.ts";
import { packs } from "../src/scene/objects/pets/packs.ts";

const dir = join(import.meta.dirname, "../../../apps/web/public/creature-thumbnails");

it("ships a small, versioned PNG for every built-in body", () => {
  const bodies = packs()[0]!.creatures;
  for (const dark of [false, true]) {
    const folder = dark ? join(dir, "dark") : dir;
    const expected = bodies.filter((body) => !dark || body.from === "figure");
    expect(readdirSync(folder).filter((file) => file.endsWith(".png")).sort()).toEqual(expected.map(({ ref }) => ref + ".png").sort());
    for (const { ref } of expected) {
      const png = readFileSync(join(folder, ref + ".png"));
      const data = `data:image/png;base64,${png.toString("base64")}`;
      expect(creatureThumbnailOf(data), ref).toBe(data);
      const hash = createHash("sha256").update(png).digest("hex").slice(0, 12);
      expect(eggCreatureThumbnail(ref, "/bodies", dark)).toBe(`/bodies/${dark ? "dark/" : ""}${ref}.png?v=${hash}`);
    }
  }
  for (const { ref } of bodies.filter((body) => body.from !== "figure")) {
    expect(eggCreatureThumbnail(ref, "/bodies", true)).toBe(eggCreatureThumbnail(ref, "/bodies"));
  }
  expect(Object.keys(versions).sort()).toEqual(bodies.map(({ ref }) => ref).sort());
});

it("keeps a custom PNG through the document clamp", () => {
  const thumbnail = `data:image/png;base64,${readFileSync(join(dir, "fox.png")).toString("base64")}`;
  const legacy = clampCreature({}).doc;
  expect(legacy).not.toHaveProperty("thumbnail");
  expect(clampCreature({ ...legacy, thumbnail })).toEqual({ doc: { ...legacy, thumbnail }, fixed: [] });
  const broken = thumbnail.slice(0, 52) + "==";
  expect(clampCreature({ ...legacy, thumbnail: broken }).doc).not.toHaveProperty("thumbnail");
});
