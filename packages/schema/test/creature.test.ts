import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { clampCreature, copyCreature, CREATURE_BOX, CREATURE_FILE, CREATURE_GAITS, CREATURE_LIMITS, CREATURE_MOVES, ownCreatureId, shapeBox } from "../src/creature.ts";
import type { CreatureDoc, CreatureSolid } from "../src/creature.ts";

const every = (doc: CreatureDoc): CreatureSolid[] => [...doc.body, ...(doc.head?.parts ?? []), ...(doc.arms?.parts ?? []), ...(doc.feet?.parts ?? []), ...(doc.tail?.parts ?? [])];
const finite = (v: unknown): boolean => (typeof v === "number" ? Number.isFinite(v) : Array.isArray(v) ? v.every(finite) : v && typeof v === "object" ? Object.values(v).every(finite) : true);

/** What any clamped document must be, whatever went in. */
function sculpts(doc: CreatureDoc) {
  expect(doc.v).toBe(1);
  expect(doc.body.length).toBeGreaterThan(0);
  expect(finite(doc)).toBe(true);
  expect(CREATURE_GAITS).toContain(doc.move.gait);
  expect(JSON.stringify(doc).length).toBeLessThan(CREATURE_LIMITS.bytes);
  let low = Infinity;
  let high = -Infinity;
  for (const s of every(doc)) {
    const [lo, hi] = shapeBox(s, true);
    low = Math.min(low, lo[1]);
    high = Math.max(high, hi[1]);
    expect(Math.max(-lo[0], hi[0])).toBeLessThan(CREATURE_BOX.x + 0.75);
    expect(s.colour).toMatch(/^#[0-9A-F]{6}$/);
    expect(s.melt).toBeGreaterThan(0);
  }
  // It stands on the floor and is about one unit tall.
  expect(low).toBeGreaterThan(-0.06);
  expect(low).toBeLessThan(0.06);
  expect(high).toBeGreaterThan(0.2);
  expect(high).toBeLessThan(CREATURE_BOX.y + 0.01);
  // Clamping what is already clamped changes nothing.
  const again = clampCreature(doc);
  expect(again.fixed).toEqual([]);
  expect(again.doc).toEqual(doc);
}

describe("clampCreature", () => {
  it("never refuses: junk in, a creature that sculpts out, and it says so", () => {
    for (const junk of [undefined, null, 7, "nonsense", "[1,2", [], [1, 2], {}, { body: "a ball" }, { body: [null, 3, { kind: "blob" }] }, { body: [{ kind: "ball" }] }, { body: [{ kind: "ball", at: [0, NaN, 0], r: Infinity }] }]) {
      const { doc, fixed } = clampCreature(junk);
      sculpts(doc);
      if (junk !== undefined && !(junk && typeof junk === "object" && !Array.isArray(junk) && Object.keys(junk).length === 0)) expect(fixed.length, JSON.stringify(junk)).toBeGreaterThan(0);
    }
    expect(clampCreature({ body: [{ kind: "blob" }] }).fixed.join(" ")).toMatch(/kind "blob" is not one of ball, limb, box, cone, ring/);
  });

  it("reads a document written as text", () => {
    const { doc, fixed } = clampCreature(JSON.stringify({ name: "Dot", body: [{ kind: "ball", at: [0, 0.4, 0], r: 0.4, colour: "#ff0080" }] }));
    expect(fixed).toEqual([]);
    expect(doc.name).toBe("Dot");
    expect(doc.body[0]).toMatchObject({ kind: "ball", colour: "#FF0080", mirror: false });
  });

  it("brings one written at any size, anywhere, to one unit tall on the floor in the middle", () => {
    // Written in centimetres, up in the air and off to one side.
    const { doc, fixed } = clampCreature({ body: [{ kind: "ball", at: [300, 250, 0], r: 60, colour: "#3D6BFF" }, { kind: "ball", at: [300, 340, 0], r: 40, colour: "#3D6BFF" }], eyes: { x: 15, y: 345, r: 6 } });
    sculpts(doc);
    expect(fixed.join(" ")).toMatch(/made one unit tall/);
    expect(fixed.join(" ")).toMatch(/moved to the middle/);
    expect(fixed.join(" ")).toMatch(/put on the floor/);
    const [lo, hi] = shapeBox(doc.body[0]!);
    expect(lo[1]).toBeCloseTo(0, 2);
    expect((lo[0] + hi[0]) / 2).toBeCloseTo(0, 2);
    // The eyes went with it.
    expect(doc.eyes!.y).toBeGreaterThan(0.6);
    expect(doc.eyes!.y).toBeLessThan(1);
    expect(doc.eyes!.r).toBeGreaterThanOrEqual(0.02);
  });

  it("brings numbers into range, one by one, and names each", () => {
    const { doc, fixed } = clampCreature({
      body: [{ kind: "ball", at: [0, 0.4, 0], r: 0.4, colour: "#FFD338" }, { kind: "limb", a: [0, 0.8, 0], b: [0, 0.8, 0], ra: 0, rb: 0, melt: 3 }, { kind: "box", at: [0, 0.4, 0.2], half: [0.1, 0, 0.1], round: 5 }, { kind: "cone", a: [0, 0.8, 0], b: [0, 0.95, 0], ra: 0, rb: 0 }, { kind: "ring", at: [0, 0.9, 0], r: 0.001, thick: 9 }],
      move: { gait: "moonwalk", speed: 40, bounce: -3, hover: "high" },
      sizes: [2, 0.1, 0.5, 0.4],
    });
    sculpts(doc);
    const said = fixed.join("\n");
    expect(said).toMatch(/body\[1\]: .*ra 0 to 0.014/);
    expect(said).toMatch(/body\[1\]: melt 3 brought to/);
    expect(said).toMatch(/body\[2\]: .*half 0 to 0.014/);
    expect(said).toMatch(/move.gait: "moonwalk" is not one of/);
    expect(said).toMatch(/move.speed: 40 brought to 2/);
    expect(said).toMatch(/move.bounce: -3 brought to 0/);
    expect(said).toMatch(/move.hover: not a number/);
    expect(said).toMatch(/sizes: brought to/);
    expect(doc.move).toMatchObject({ gait: "hop", speed: 2, bounce: 0, hover: 0 });
    expect(doc.sizes).toEqual([1.2, 1.2, 1.2, 1.2]);
  });

  it("cuts lists that are too long and drops what it does not know", () => {
    const ball = { kind: "ball", at: [0, 0.4, 0], r: 0.3, colour: "#FFD338" };
    const { doc, fixed } = clampCreature({ body: Array.from({ length: 80 }, () => ball), paints: Array.from({ length: 80 }, () => ball), horns: 2, rig: {}, name: "x".repeat(200), id: "a b/c!" });
    sculpts(doc);
    expect(doc.body.length).toBe(CREATURE_LIMITS.body);
    expect(doc.paints.length).toBe(CREATURE_LIMITS.paints);
    expect(doc.name.length).toBe(CREATURE_LIMITS.name);
    expect(doc.id).toBe("abc");
    expect(fixed.join(" ")).toMatch(/unknown: horns, rig, dropped/);
    expect(fixed.join(" ")).toMatch(/80 solids, kept the first 24/);
    expect(doc).not.toHaveProperty("horns");
  });

  it("has no grey: a colour with no hue takes a little violet, and a bad colour takes the coat's", () => {
    const { doc, fixed } = clampCreature({ body: [{ kind: "ball", at: [0, 0.4, 0], r: 0.4, colour: "#808080" }, { kind: "ball", at: [0, 0.8, 0], r: 0.2, colour: "teal-ish" }, { kind: "ball", at: [0, 0.9, 0], r: 0.1, colour: "#fff" }, { kind: "ball", at: [0, 0.9, 0.1], r: 0.05, colour: "blue" }] });
    sculpts(doc);
    const [r, g, b] = [1, 3, 5].map((i) => Number.parseInt(doc.body[0]!.colour.slice(i, i + 2), 16));
    expect(b! - Math.max(r!, g!)).toBeGreaterThan(22);
    expect(fixed.join(" ")).toMatch(/#808080 is grey, which Opal does not use/);
    expect(fixed.join(" ")).toMatch(/colour "teal-ish" is not #RRGGBB/);
    expect(doc.body[2]!.colour).toBe("#FFFFFF");
    expect(doc.body[3]!.colour).toBe("#3D6BFF");
  });

  it("writes a pair on the right, gives a limb a pivot and a tip, and drops a limb with nothing in it", () => {
    const body = [{ kind: "ball", at: [0, 0.45, 0], r: 0.4, colour: "#27C9B8" }];
    const { doc, fixed } = clampCreature({
      body: [...body, { kind: "ball", at: [-0.3, 0.8, 0], r: 0.1, mirror: true }],
      arms: { parts: [{ kind: "limb", a: [-0.35, 0.5, 0], b: [-0.5, 0.3, 0], ra: 0.05, rb: 0.04, mirror: true }] },
      feet: { pivot: [0.1, 0.1, 0], tip: [0.1, 0.1, 0], parts: [{ kind: "ball", at: [0.12, 0.05, 0.05], r: [0.08, 0.05, 0.1] }] },
      tail: { parts: [] },
      head: { parts: [] },
    });
    sculpts(doc);
    expect(doc.body[1]!.kind === "ball" && doc.body[1].at[0]).toBeCloseTo(0.3);
    expect(doc.arms!.pivot[0]).toBeGreaterThan(0);
    expect(doc.arms!.tip[1]).toBeLessThan(doc.arms!.pivot[1]);
    expect(doc.arms!.parts[0]!.mirror).toBe(false);
    expect(doc.arms!.float).toBe(false);
    expect(doc.feet!.pivot).not.toEqual(doc.feet!.tip);
    expect(doc.tail).toBeUndefined();
    expect(doc.head).toBeUndefined();
    const said = fixed.join("\n");
    expect(said).toMatch(/body\[1\]: mirrored but written on the left/);
    expect(said).toMatch(/arms: written on the left, moved to the right/);
    expect(said).toMatch(/arms.pivot: missing/);
    expect(said).toMatch(/feet: its pivot and its tip were the same place/);
    expect(said).toMatch(/tail: no solids/);
  });

  it("gives it a gait its body can do", () => {
    const body = [{ kind: "ball", at: [0, 0.4, 0], r: 0.4, colour: "#FFD338" }];
    const foot = { pivot: [0.12, 0.1, 0], tip: [0.12, 0, 0.15], parts: [{ kind: "ball", at: [0.12, 0.04, 0.05], r: [0.08, 0.04, 0.1] }] };
    const arm = { pivot: [0.35, 0.5, 0], tip: [0.5, 0.3, 0], parts: [{ kind: "limb", a: [0.35, 0.5, 0], b: [0.5, 0.3, 0], ra: 0.05, rb: 0.04 }] };
    expect(clampCreature({ body }).doc.move.gait).toBe("hop");
    expect(clampCreature({ body, move: { hover: 0.2 } }).doc.move.gait).toBe("glide");
    expect(clampCreature({ body, feet: foot }).doc.move.gait).toBe("waddle");
    expect(clampCreature({ body, feet: foot, arms: arm }).doc.move.gait).toBe("stride");
    const trot = clampCreature({ body, move: { gait: "trot" } });
    expect(trot.doc.move.gait).toBe("hop");
    expect(trot.fixed.join(" ")).toMatch(/trot needs four legs \(arms and feet\), which it has not: used hop/);
    expect(clampCreature({ body, arms: arm, move: { gait: "stride" } }).fixed.join(" ")).toMatch(/stride needs feet/);
    expect(clampCreature({ body, feet: foot, arms: arm, move: { gait: "amble" } }).fixed).toEqual([]);
  });

  it("keeps a face on the body: eyes that do not overlap, a mouth under them", () => {
    const body = [{ kind: "ball", at: [0, 0.4, 0], r: 0.4, colour: "#FFD338" }];
    const { doc, fixed } = clampCreature({ body, eyes: { x: 0.01, y: 4, r: 0.05 }, mouth: { y: 0.79 } });
    sculpts(doc);
    expect(doc.eyes!.x).toBeGreaterThanOrEqual(doc.eyes!.r);
    expect(doc.eyes!.y).toBeLessThan(0.8);
    expect(doc.mouth!.y).toBeLessThan(doc.eyes!.y - doc.eyes!.r);
    expect(fixed.join(" ")).toMatch(/eyes.y: 4 is off the body/);
    expect(fixed.join(" ")).toMatch(/mouth.y: .* is not under the eyes/);
    // One eye, and no eyes at all, are both a creature.
    expect(clampCreature({ body, eyes: { x: 0, y: 0.5, r: 0.08 } }).doc.eyes!.x).toBe(0);
    expect(clampCreature({ body }).doc.eyes).toBeUndefined();
    expect(clampCreature({ body, mouth: 0.3 }).doc.mouth).toEqual({ y: 0.3 });
  });

  it("takes the look from the look's own clamp, and names what the others build on", () => {
    expect(clampCreature({ look: { style: "outline" } }).doc.look.style).toBe("outline");
    expect(clampCreature({ look: 3 }).doc.look.style).toBe("felt");
    expect(CREATURE_MOVES).toEqual(["stand", "walk", "run", "fly", "jump", "wave", "cheer", "dance", "sit", "sleep", "talk"]);
    expect(ownCreatureId("own:abc")).toBe("abc");
    expect(ownCreatureId("fox")).toBeNull();
  });

  it("is closed until its owner opens it, and a copy says what it was made after", () => {
    const body = [{ kind: "ball", at: [0, 0.4, 0], r: 0.4, colour: "#FFD338" }];
    expect(clampCreature({ body }).doc.open).toBe(false);
    expect(clampCreature({ body, open: "yes" }).doc.open).toBe(false);
    const mine = clampCreature({ id: "dot", name: "Dot", body, open: true }).doc;
    expect(mine.open).toBe(true);
    const copy = copyCreature(mine, "  Ada  ");
    expect(copy).toMatchObject({ id: "", name: "Dot", open: false, after: { name: "Dot", by: "Ada" } });
    expect(copy.body).toEqual(mine.body);
    expect(copy.body).not.toBe(mine.body);
    sculpts(copy);
    // A copy of a copy keeps the first credit.
    expect(copyCreature({ ...copy, name: "Dash" }, "Bo").after).toEqual({ name: "Dot", by: "Ada" });
    expect(clampCreature({ body, after: "someone" }).fixed.join(" ")).toMatch(/after: not a credit/);
    expect(clampCreature({ body, after: { name: "x".repeat(99) } }).doc.after!.name.length).toBe(CREATURE_LIMITS.name);
    expect(CREATURE_FILE.ext).toBe(".creature.json");
  });

  it("brings in nothing but the look, the solids and the trail, so a page can take it by itself", () => {
    for (const file of ["creature.ts", "creature-solid.ts", "creature-trail.ts"]) {
      const source = readFileSync(new URL(`../src/${file}`, import.meta.url), "utf8");
      const from = [...source.matchAll(/from "([^"]+)"/g)].map((m) => m[1]);
      for (const f of from) expect(["./creature-look.ts", "./creature-solid.ts", "./creature-trail.ts"]).toContain(f);
    }
  });

  it("keeps a trail as written, brings its numbers in, and says what it changed", () => {
    const body = [{ kind: "ball", at: [0, 0.5, 0], r: 0.5, colour: "#FF8B1F" }];
    expect(clampCreature({ body }).doc.trail).toBeUndefined();
    const plain = clampCreature({ body, trail: { shape: "flag", colours: ["#3D6BFF", "#FFD84D"] } });
    expect(plain.fixed).toEqual([]);
    expect(plain.doc.trail).toEqual({ shape: "flag", fill: "solid", way: "stay", floor: false, size: 1, rate: 1, life: 1, spread: 1, colours: ["#3D6BFF", "#FFD84D"] });
    // A line on the floor is on the floor without being told.
    expect(clampCreature({ body, trail: { shape: "track" } }).doc.trail!.floor).toBe(true);
    const wild = clampCreature({ body, trail: { shape: "comet", way: "rise", size: 40, rate: "lots", colours: ["red", "#fff", "#000000", "#123456", "#abcdef"] } });
    expect(wild.doc.trail).toMatchObject({ shape: "dot", way: "rise", size: 2.5, rate: 1 });
    expect(wild.doc.trail!.colours).toEqual(["#fff", "#000000", "#123456"]);
    expect(wild.fixed.filter((f) => f.startsWith("trail.")).length).toBe(5);
    expect(clampCreature({ body, trail: "sparkly" }).doc.trail).toBeUndefined();
    // Clamped again it is the same, and says nothing.
    const again = clampCreature(wild.doc);
    expect(again.doc.trail).toEqual(wild.doc.trail);
    expect(again.fixed.filter((f) => f.startsWith("trail"))).toEqual([]);
  });
});
