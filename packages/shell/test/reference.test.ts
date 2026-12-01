import { clampCreature } from "@egg/schema/creature";
import { describe, expect, it } from "vitest";
import { SAMPLES } from "../demo/creatures/index.ts";
import { compileCreature } from "../src/scene/objects/pets/compile.ts";
import { inspectCreature } from "../src/scene/objects/pets/inspect.ts";
import { bands, bandsOf, describeCreature, describeModel, palette, roughCreature, silhouette, toByte } from "../src/scene/objects/pets/measure.ts";
import { field } from "../src/scene/objects/pets/sdf.ts";

const sample = (id: string) => SAMPLES.find((s) => s.doc.id === id)!.doc;

/** Points over an upright cone one unit tall, wide at the floor, red below and blue above, with a hand held clear of it. */
function cone(): { points: number[]; rgb: number[] } {
  const points: number[] = [];
  const rgb: number[] = [];
  for (let i = 0; i < 6000; i++) {
    const y = (i % 100) / 99;
    const a = i * 2.399;
    const r = 0.4 * (1 - y) + 0.05;
    points.push(Math.cos(a) * r, y, Math.sin(a) * r * 0.5);
    rgb.push(...(y < 0.5 ? [255, 40, 40] : [40, 40, 255]));
  }
  for (let i = 0; i < 300; i++) {
    points.push(0.7 + (i % 10) * 0.004, 0.5 + (i % 7) * 0.004, 0);
    rgb.push(255, 220, 60);
  }
  return { points, rgb };
}

describe("looking at a shape as numbers", () => {
  it("reads an outline from a picture's coverage", () => {
    // A disc in the lower middle of a 48 by 48 picture.
    const alpha = new Uint8ClampedArray(48 * 48);
    for (let y = 0; y < 48; y++) for (let x = 0; x < 48; x++) if (Math.hypot(x - 24, y - 34) < 11) alpha[y * 48 + x] = 255;
    const grid = silhouette(alpha, 48, 48, 12, 12);
    expect(grid.length).toBe(12);
    expect(grid.every((row) => row.length === 12)).toBe(true);
    expect(grid.slice(0, 5).join("")).not.toContain("#");
    expect(grid[8]).toBe("...######...");
    expect(grid.join("").split("#").length - 1).toBeGreaterThan(20);
  });

  it("names the few colours something is made of, most of it first", () => {
    const rgb = [...Array.from({ length: 70 }, () => [255, 122, 46]), ...Array.from({ length: 25 }, () => [250, 250, 250]), ...Array.from({ length: 5 }, () => [42, 27, 61])].flat();
    const found = palette(rgb);
    expect(found.map((c) => c.colour)).toEqual(["#FF7A2E", "#FAFAFA", "#2A1B3D"]);
    expect(found.map((c) => c.share)).toEqual([0.7, 0.25, 0.05]);
    expect(Math.round(toByte(1))).toBe(255);
    expect(Math.round(toByte(0.2158))).toBe(128);
  });

  it("measures how wide and deep a shape is at each height, leaving out what is held clear of it", () => {
    const { points, rgb } = cone();
    const of = bands(points, rgb);
    expect(of.length).toBe(7);
    // Wide at the floor, narrow at the top, half as deep as wide, and the hand beside it is not the trunk.
    expect(of[0]!.wide).toBeGreaterThan(0.7);
    expect(of[6]!.wide).toBeLessThan(0.25);
    expect(of[3]!.wide).toBeLessThan(0.6);
    expect(of[0]!.deep / of[0]!.wide).toBeCloseTo(0.5, 1);
    expect(of[0]!.colour).toBe("#FF2828");
    expect(of[6]!.colour).toBe("#2828FF");
  });

  it("writes a rough of a shape as a creature that sculpts, wide where the shape is wide", () => {
    const { points, rgb } = cone();
    const rough = roughCreature("cone", bands(points, rgb));
    expect(rough.after).toEqual({ name: "cone" });
    expect(rough.body.length).toBe(7);
    expect(clampCreature(rough).fixed).toEqual([]);
    expect(rough.arms).toBeUndefined();
    expect(rough.eyes).toBeUndefined();
    const d = field(compileCreature(rough).parts);
    expect(d(0, 0.5, 0)).toBeLessThan(0);
    expect(d(0.3, 0.1, 0)).toBeLessThan(0);
    expect(d(0.3, 0.9, 0)).toBeGreaterThan(0);
    // One stack with no gaps in it: nothing to say but that it has no face.
    expect(inspectCreature(rough)).toEqual([]);
  });

  it("says a creature and a model in a few lines a hatchling can go by", () => {
    const said = describeCreature(sample("gumdrop"));
    expect(said).toMatch(/^Gumdrop\. Moves by hop\./);
    expect(said).toMatch(/Arms \(hanging in the air\): "mitt" ball #FFD338/);
    expect(said).toMatch(/No feet\./);
    expect(said).toMatch(/Eyes: two, 0\.26 apart/);
    expect(describeCreature(sample("halo"))).toMatch(/Eyes: one, in the middle[\s\S]*Wings of pearl/);
    expect(describeCreature({ ...sample("peach"), after: { name: "Plum", by: "Ada" } })).toMatch(/made after Plum by Ada/);
    expect(bandsOf(sample("telly")).length).toBe(7);
    const { points, rgb } = cone();
    const model = describeModel("cone", [0.9, 1, 0.45], palette(rgb), bands(points, rgb), ["..##..", ".####."], ["..#...", ".###.."]);
    expect(model).toMatch(/"cone" is a 3D model, not a creature document/);
    expect(model).toMatch(/Colours: #FF2828 \d+%/);
    expect(model).toMatch(/From its left side \(front to the right\):\n\.\.#\.\.\./);
  });
});
