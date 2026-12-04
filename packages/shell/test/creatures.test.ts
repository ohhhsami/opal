import { activeCreatureRef, clampCreature, CREATURE_ANCHORS, CREATURE_MOVES, CREATURE_ONCE } from "@egg/schema/creature";
import type { CreatureDoc } from "@egg/schema/creature";
import type { Object3D } from "three/webgpu";
import { Matrix4, Vector3 } from "three/webgpu";
import { describe, expect, it } from "vitest";
import { RAW, SAMPLES } from "../demo/creatures/index.ts";
import { FELT } from "../src/scene/objects/looks/look.ts";
import type { Look } from "../src/scene/objects/looks/look.ts";
import { makeMaterials } from "../src/scene/objects/materials.ts";
import { compileCreature, shapeOf } from "../src/scene/objects/pets/compile.ts";
import { makeCreature } from "../src/scene/objects/pets/creature.ts";
import { inspectCreature } from "../src/scene/objects/pets/inspect.ts";
import { rest } from "../src/scene/objects/pets/motion.ts";
import { askOf, hasOf, MOVE_SECONDS } from "../src/scene/objects/pets/moves.ts";
import { FIGURES } from "../src/scene/objects/pets/figures/index.ts";
import { MONSTERS } from "../src/scene/objects/pets/monsters/index.ts";
import { dropCreature, figureFor, forgetCreature, ownedCreature, packs, registerCreature, resolveCreature, sculptCreature } from "../src/scene/objects/pets/packs.ts";
import { makePet } from "../src/scene/objects/pets/pet.ts";
import type { Creature, Mood } from "../src/scene/objects/pets/pet.ts";
import { PLAIN } from "../src/scene/objects/pets/form.ts";
import { box, cone, field, ring } from "../src/scene/objects/pets/sdf.ts";
import { sculpt, sculptForm } from "../src/scene/objects/pets/sculpt.ts";
import { SPECIES } from "../src/types.ts";

const mats = makeMaterials();
const sample = (id: string): CreatureDoc => SAMPLES.find((s) => s.doc.id === id)!.doc;
const AWAKE: Mood = { busy: false, hover: false, still: false };
/** A body with nothing but itself: no arms, no feet, no tail, no neck, no eyes. */
const lump = clampCreature({ id: "lump", body: [{ kind: "box", at: [0, 0.4, 0], half: [0.3, 0.4, 0.3], round: 0.1, colour: "#FF6FA5" }] }).doc;

/** Every number that places a piece of a creature, so two moments can be told apart. */
function pose(c: Creature): number[] {
  const out: number[] = [];
  c.group.traverse((o: Object3D) => out.push(o.position.x, o.position.y, o.position.z, o.rotation.x, o.rotation.y, o.rotation.z, o.scale.x, o.scale.y, o.scale.z));
  return out;
}
/** Plays a move for a while and gives back each moment's pose and how far off the floor it was. */
function run(c: Creature, move: (typeof CREATURE_MOVES)[number] | null, seconds = 3, mood: Mood = AWAKE, from = 0) {
  if (move !== undefined) c.play(move);
  const poses: number[][] = [];
  const lifts: number[] = [];
  for (let t = from; t < from + seconds; t += 1 / 30) {
    lifts.push(c.tick(t, mood));
    poses.push(pose(c));
  }
  return { poses, lifts };
}
const apart = (a: number[][], b: number[][]): number => Math.max(...a.slice(0, b.length).map((p, i) => Math.max(...p.map((v, j) => Math.abs(v - b[i]![j]!)))));

describe("the solids a document adds", () => {
  it("measures a box, a cone and a ring from their surfaces", () => {
    const b = box([0, 0, 0], [0.3, 0.2, 0.1], 0.05);
    expect(b(0, 0, 0)).toBeCloseTo(-0.1, 6);
    expect(b(0.5, 0, 0)).toBeCloseTo(0.2, 6);
    expect(b(0.3, 0.2, 0.1)).toBeGreaterThan(0);
    // Tilted a quarter turn about z, its long side stands up.
    expect(box([0, 0, 0], [0.3, 0.2, 0.1], 0.05, [0, 0, Math.PI / 2])(0, 0.29, 0)).toBeLessThan(0);
    const c = cone([0, 0, 0], [0, 0.4, 0], 0.2, 0);
    expect(c(0, 0.1, 0)).toBeLessThan(0);
    expect(c(0, -0.1, 0)).toBeCloseTo(0.1, 6);
    expect(c(0.19, 0.38, 0)).toBeGreaterThan(0);
    // The same radius at both ends is a cylinder.
    expect(cone([0, 0, 0], [0, 0.4, 0], 0.2, 0.2)(0.3, 0.2, 0)).toBeCloseTo(0.1, 6);
    const r = ring([0, 0, 0], 0.3, 0.05);
    expect(r(0.3, 0, 0)).toBeCloseTo(-0.05, 6);
    expect(r(0, 0, 0)).toBeCloseTo(0.25, 6);
    expect(r(0, 0.2, 0.3)).toBeCloseTo(0.15, 6);
  });
});

describe("compiling a document", () => {
  it("turns each sample into a form that stands on the floor, with what the document said", () => {
    for (const { doc, fixed } of SAMPLES) {
      expect(fixed, doc.name).toEqual([]);
      const form = compileCreature(doc);
      const d = field([...form.parts, ...(form.head?.parts ?? [])]);
      expect(d(0, form.top * 0.5, 0), doc.name).toBeLessThan(0);
      expect(d(0, -0.05, 0), doc.name).toBeGreaterThan(0);
      expect(d(0, form.top + 0.05, 0), doc.name).toBeGreaterThan(0);
      expect(form.gait).toBe(doc.move.gait);
      expect(form.tune).toMatchObject({ speed: doc.move.speed, hover: doc.move.hover });
      expect(form.arms.parts.length).toBe(doc.arms?.parts.length ?? 0);
      expect(form.feet.parts.length).toBe(doc.feet?.parts.length ?? 0);
      expect(!!form.eyes.none).toBe(!doc.eyes);
      expect(!!form.wing.none).toBe(!doc.wings);
      // Each written solid is the surface it says: its own middle is inside it.
      for (const s of doc.body) {
        const at = s.kind === "limb" || s.kind === "cone" ? s.a.map((v, i) => (v + s.b[i]!) / 2) : s.at;
        if (s.kind !== "ring") expect(shapeOf(s)(at[0]!, at[1]!, at[2]!), `${doc.name} ${s.name}`).toBeLessThan(0);
      }
    }
    expect(SAMPLES.length).toBeGreaterThanOrEqual(5);
    expect(Object.keys(RAW)).toEqual(SAMPLES.map((s) => s.doc.id));
  });

  it("gives a body with no limbs the places they would be, and a tail its own frame", () => {
    const bare = compileCreature(lump);
    expect(bare.arms.parts).toEqual([]);
    expect(bare.arms.pivot[0]).toBeGreaterThan(0.1);
    expect(bare.feet.parts).toEqual([]);
    expect(bare.eyes.none).toBe(true);
    const tuffet = compileCreature(sample("tuffet"));
    // The tail's solids are about its root.
    expect(field(tuffet.tail!.parts)(0, 0, 0)).toBeLessThan(0);
    expect(tuffet.tail!.pivot).toEqual(sample("tuffet").tail!.pivot);
  });

  it("sculpts a document in well under a second", () => {
    const times = SAMPLES.map(({ doc }) => {
      const t0 = performance.now();
      const s = sculptForm(compileCreature(doc));
      const ms = performance.now() - t0;
      expect(s.body.getAttribute("position").count, doc.name).toBeGreaterThan(2000);
      expect(s.body.getAttribute("color").count).toBe(s.body.getAttribute("position").count);
      expect(!!s.arm).toBe(!!doc.arms);
      expect(!!s.foot).toBe(!!doc.feet);
      expect(!!s.tail).toBe(!!doc.tail);
      return ms;
    });
    expect(Math.max(...times)).toBeLessThan(900);
  });

  it("says what it measured that the writer may not have meant", () => {
    expect(inspectCreature(sample("gumdrop"))).toEqual([]);
    expect(inspectCreature(sample("halo")).join(" ")).toMatch(/body\[4\] "halo" touches nothing: it hangs 0\.\d+ clear/);
    const odd = clampCreature({
      body: [{ kind: "ball", at: [0, 0.4, 0], r: 0.4, colour: "#FFD338" }, { name: "pip", kind: "ball", at: [0, 0.4, 0], r: 0.1 }, { name: "moon", kind: "ball", at: [0.5, 1.1, 0], r: 0.08 }],
      arms: { pivot: [0.6, 0.5, 0], tip: [0.66, 0.36, 0], parts: [{ kind: "ball", at: [0.63, 0.4, 0], r: 0.06 }] },
    }).doc;
    const notes = inspectCreature(odd).join("\n");
    expect(notes).toMatch(/body\[1\] "pip" is wholly inside other solids and will not show/);
    expect(notes).toMatch(/body\[2\] "moon" touches nothing/);
    expect(notes).toMatch(/arms: 0\.\d+ clear of the body\. Set "float": true/);
    const face = (eyes: object) => inspectCreature(clampCreature({ body: [{ kind: "ball", at: [0, 0.4, 0], r: 0.4, colour: "#FFD338" }], eyes }).doc).join("\n");
    expect(face({ x: 0.39, y: 0.4, r: 0.03 })).toMatch(/eyes: the surface there faces sideways/);
    expect(face({ x: 0.45, y: 0.4, r: 0.03 })).toMatch(/eyes: seen from the front there is no body/);
    expect(face({ x: 0.14, y: 0.45, r: 0.05 })).toBe("");
  });
});

describe("references and packs", () => {
  it("resolves the ten, a Monster and a made creature, and falls back to the figure the seed gives", () => {
    expect(resolveCreature("fox")).toEqual({ ref: "fox", pack: "Built-in", from: "ten", known: true });
    for (const name of Object.keys(MONSTERS)) expect(resolveCreature(name)).toMatchObject({ ref: activeCreatureRef(name), pack: "Built-in", from: "monster", known: true });
    for (const name of Object.keys(FIGURES)) {
      const ref = activeCreatureRef(name);
      expect(resolveCreature(name)).toEqual({ ref, pack: "Built-in", from: "figure", known: true, doc: FIGURES[ref] });
    }
    const builtin = packs()[0]!.creatures.map(({ ref }) => ref);
    for (const [old, replacement] of [["chick", "hamster"], ["duckling", "bunny"], ["penguin", "kitten"], ["owl", "fox"], ["bluebird", "puppy"], ["yolky", "pebbo"], ["peeps", "blub"], ["embry", "rimo"]] as const) {
      expect(builtin).not.toContain(old);
      expect(builtin).toContain(replacement);
      expect(resolveCreature(old)).toEqual(resolveCreature(replacement));
    }
    const lost = resolveCreature("own:nobody", "e_1:h_first");
    const stand = figureFor("e_1:h_first");
    expect(lost).toEqual({ ref: stand, pack: "Built-in", from: "figure", known: false, doc: FIGURES[stand] });
    expect(Object.keys(FIGURES)).toContain(resolveCreature("dragon").ref);
    expect(resolveCreature("dragon").ref).toBe(figureFor("dragon"));
    expect(resolveCreature(undefined, "seed").ref).toBe(figureFor("seed"));
    expect(resolveCreature(null, "seed")).toMatchObject({ from: "figure", known: false });

    const ref = registerCreature(lump);
    expect(ref).toBe("own:lump");
    expect(resolveCreature(ref)).toMatchObject({ pack: "Yours", from: "made", known: true, doc: lump });
    expect(ownedCreature(ref)).toBe(lump);
    // One list of everything Egg brings (the ten, the Monsters, the figures), and what was made.
    const all = packs();
    expect(all.map((p) => p.name)).toEqual(["Built-in", "Yours"]);
    expect(all[0]!.creatures.map((c) => c.ref)).toEqual([...SPECIES, ...Object.keys(MONSTERS), ...Object.keys(FIGURES)].filter((ref) => activeCreatureRef(ref) === ref));
    expect(new Set(all[0]!.creatures.map((c) => c.ref)).size).toBe(all[0]!.creatures.length);
    expect(all[1]!.creatures).toContainEqual({ ref, name: "lump", from: "made" });
    forgetCreature("lump");
    expect(resolveCreature(ref).known).toBe(false);
  });

  it("sculpts each creature once: by reference, by reference and stage, by document", () => {
    expect(sculptCreature(resolveCreature("chick"), 1)).toBe(sculptCreature(resolveCreature("chick"), 4));
    expect(sculptCreature(resolveCreature("chick"), 1)).toBe(sculpt("hamster"));
    const first = Object.keys(MONSTERS)[0];
    if (first) {
      const m = resolveCreature(first);
      expect(sculptCreature(m, 2)).toBe(sculptCreature(m, 2));
      expect(sculptCreature(m, 1).form).toBe(sculptCreature(m, 1).form);
    }
    const doc = sample("peach");
    const made = sculptCreature(doc, 2);
    expect(sculptCreature(doc, 4)).toBe(made);
    dropCreature(doc);
    expect(sculptCreature(doc, 2)).not.toBe(made);
  });

  it("keeps the old way in working: a species by name, and any reference through makePet", () => {
    const fox = makePet("fox", 2, mats, 0.3);
    expect(fox.tick(0.5, AWAKE)).toBeGreaterThanOrEqual(0);
    registerCreature(sample("telly"));
    const telly = makePet("own:telly", 2, mats);
    expect(telly.height).toBe(sample("telly").sizes[1]);
    forgetCreature("telly");
  });
});

describe("a made creature", () => {
  it("has every anchor, each in the creature's own frame at rest", () => {
    for (const what of ["fox", "chick", sample("gumdrop"), sample("tuffet"), lump] as const) {
      const c = makeCreature(what, 2, mats);
      c.tick(0, { ...AWAKE, still: true });
      c.group.updateMatrixWorld(true);
      const root = c.anchors.root.matrixWorld;
      for (const name of CREATURE_ANCHORS) {
        const m = c.anchors[name].matrixWorld;
        const where = new Vector3(0.2, 0.5, 0.1).applyMatrix4(new Matrix4().copy(root).invert().multiply(m));
        expect(where.distanceTo(new Vector3(0.2, 0.5, 0.1)), `${typeof what === "string" ? what : what.id} ${name}`).toBeLessThan(0.02);
      }
    }
  });

  it("is built with its look's materials and dressed once", () => {
    const calls: string[] = [];
    const doc = clampCreature({ ...(RAW.peach as object), look: { style: "outline" } }).doc;
    const look: Look = {
      materials: (base, l) => (calls.push(`materials ${l.style}`), base),
      dress: (dressed, l) => void calls.push(`dress ${l.style} ${Object.keys(dressed.anchors).length} ${dressed.group.children.length > 0}`),
    };
    makeCreature(doc, 4, mats, { look });
    expect(calls).toEqual(["materials outline", "dress outline 8 true"]);
    calls.length = 0;
    makeCreature("fox", 2, mats, { look });
    expect(calls).toEqual(["materials felt", "dress felt 8 true"]);
    expect(makeCreature("own:nobody", 2, mats, { look: FELT, seed: "s" })).toMatchObject({ known: false, ref: figureFor("s") });
  });

  it("plays every move on a body with no limbs, each one its own", () => {
    const still = run(makeCreature(lump, 2, mats), null).poses;
    for (const move of CREATURE_MOVES) {
      const { poses, lifts } = run(makeCreature(lump, 2, mats), move);
      expect(poses.every((p) => p.every(Number.isFinite)), move).toBe(true);
      expect(lifts.every((l) => Number.isFinite(l) && l > -0.01), move).toBe(true);
      if (move !== "stand") expect(apart(poses, still), move).toBeGreaterThan(0.03);
    }
    // And what each asks is told apart with nothing to move but the body itself.
    const none = hasOf("hop", false, false);
    const said = CREATURE_MOVES.map((move) => JSON.stringify([0.3, 0.7, 1.1].map((t) => askOf(move, t, none, [1.5, 0.8], PLAIN))));
    expect(new Set(said).size).toBe(CREATURE_MOVES.length);
  });

  it("plays every move on every sample and on the ten, at every stage it can be", () => {
    for (const what of [...SAMPLES.map((s) => s.doc), "puppy", "penguin", "bunny"] as const) for (const stage of [1, 4]) for (const move of CREATURE_MOVES) {
      const c = makeCreature(what, stage, mats);
      const { poses, lifts } = run(c, move, 2);
      expect(poses.every((p) => p.every(Number.isFinite)), `${typeof what === "string" ? what : what.id} ${move}`).toBe(true);
      // Only flying and jumping take it far off the floor: everything else is done on it.
      const high = Math.max(...lifts.slice(30));
      if (move === "fly") expect(high, `${typeof what === "string" ? what : what.id} flies`).toBeGreaterThan(0.25);
      else if (move !== "jump" && move !== "cheer" && move !== "run" && move !== "walk" && move !== "dance") expect(high, `${typeof what === "string" ? what : what.id} ${move} at ${stage}`).toBeLessThan(0.2);
    }
  });

  it("leaves the floor in a jump, and comes back to its mood after a move done once", () => {
    const c = makeCreature(sample("prickle"), 2, mats);
    expect(Math.max(...run(c, "jump", 1.5).lifts)).toBeGreaterThan(0.15);
    c.play("wave", true);
    expect(c.playing()).toBe("wave");
    run(c, undefined as never, MOVE_SECONDS.wave! / sample("prickle").move.speed + 0.2, AWAKE, 10);
    expect(c.playing()).toBeNull();
    expect(CREATURE_ONCE.every((m) => MOVE_SECONDS[m] !== undefined)).toBe(true);
  });

  it("moves in its own way: the same body with another tuning does not move alike", () => {
    const tuned = (move: object) => makeCreature(clampCreature({ ...(RAW.gumdrop as object), move: { gait: "hop", ...move } }).doc, 2, mats);
    const high = Math.max(...run(tuned({ bounce: 2 }), "walk").lifts);
    const low = Math.max(...run(tuned({ bounce: 0.4 }), "walk").lifts);
    expect(high).toBeGreaterThan(low * 2.5);
    // A quicker one takes more hops in the same time.
    const hops = (lifts: number[]) => lifts.filter((l, i) => i > 0 && l > 0.02 && lifts[i - 1]! <= 0.02).length;
    expect(hops(run(tuned({ speed: 2 }), "walk", 6).lifts)).toBeGreaterThan(hops(run(tuned({ speed: 0.6 }), "walk", 6).lifts) * 2);
    // One that hovers stands off the floor, and comes down to sleep.
    const peach = makeCreature(sample("peach"), 2, mats);
    expect(Math.min(...run(peach, null, 1).lifts)).toBeGreaterThan(0.05);
    expect(run(peach, "sleep", 3).lifts.at(-1)).toBeLessThan(0.01);
    expect(apart(run(tuned({ sway: 2 }), "dance").poses, run(tuned({ sway: 0 }), "dance").poses)).toBeGreaterThan(0.05);
  });

  it("is driven by its mood as the ten are: the room's life and the world's flight", () => {
    for (const what of [sample("telly"), sample("halo"), lump, "fox"] as const) {
      const name = typeof what === "string" ? what : what.id;
      // The room: it walks as far as it has gone, and sleeps.
      const walker = makeCreature(what, 2, mats);
      const stood = run(walker, null, 1).poses;
      const walking: number[][] = [];
      for (let t = 0; t < 1; t += 1 / 30) {
        walker.tick(1 + t, { ...AWAKE, pace: 0.5, walked: t * 0.9 });
        walking.push(pose(walker));
      }
      expect(apart(walking, stood), `${name} walks`).toBeGreaterThan(0.02);
      const asleep = run(makeCreature(what, 2, mats), null, 2, { ...AWAKE, asleep: 1 }).poses;
      expect(apart(asleep, stood), `${name} sleeps`).toBeGreaterThan(0.02);
      // The world: fully grown it is on the wing at the height it is told, wings or none, and lands when told to.
      const flyer = makeCreature(what, 4, mats);
      const up = run(flyer, null, 4, { ...AWAKE, pace: 0.6, turn: 1, alt: 0.8 }).lifts;
      expect(up.at(-1), `${name} flies`).toBeGreaterThan(0.5);
      const down = run(flyer, null, 4, { ...AWAKE, pace: 0, alt: 0.8, down: true }, 4).lifts;
      expect(down.at(-1), `${name} lands`).toBeLessThan(0.15);
    }
  });

  it("stands still for someone who asked for less motion", () => {
    const c = makeCreature(sample("gumdrop"), 2, mats);
    c.play("dance");
    const { poses } = run(c, undefined as never, 1, { ...AWAKE, still: true });
    expect(apart(poses.slice(1), poses.slice(0, -1))).toBe(0);
    expect(rest().say).toBe(0);
  });
});
