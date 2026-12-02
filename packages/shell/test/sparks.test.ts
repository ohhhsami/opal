import { describe, expect, it } from "vitest";
import type { Mesh, Object3D } from "three/webgpu";
import { Vector3 } from "three/webgpu";
import { ROOM_PITCH } from "../src/engine/constants.ts";
import { arrange } from "../src/life/layout.ts";
import { areasFor, AT_BOARD, STEP } from "../src/life/areas.ts";
import { AT_TV } from "../src/life/places.ts";
import { makeMaterials } from "../src/scene/objects/materials.ts";
import { desk, GAME_ROUND, pad, ROUND } from "../src/scene/objects/pets/motion.ts";
import { formOf, resolveCreature } from "../src/scene/objects/pets/packs.ts";
import { makePet } from "../src/scene/objects/pets/pet.ts";
import { HIP as RIG_HIP } from "../src/scene/objects/pets/rig.ts";
import { buildOf, deskHold, HIP, hold, knobAt, nibAt, padHold, penDown, ROOM_SIZE, thumbBeat, THUMBS, writing } from "../src/scene/objects/sparkHands.ts";
import type { Build, Stand } from "../src/scene/objects/sparkHands.ts";
import { BUDGET, buffers, CONSOLE, DASH, fill, LONGEST, OVER, PICTURE, PLUS, rnd, shareFor, SLOTS, spark, sparkAt, SQUARE, underLines, underPicture } from "../src/scene/objects/sparks.ts";
import type { Emitter } from "../src/scene/objects/sparks.ts";
import { brightness, hsl, ownColour, tintsFor } from "../src/scene/objects/sparkTints.ts";

const EYE = { y: 2.15, z: 8.1 };
const areas = areasFor(2.6);
const layout = arrange(areas, { tvs: 1, workers: 1, lines: 5, tables: 0 }, 2.6);
const board = layout.boards[0]!;
const tv = layout.tvs[0]!;
const chick = buildOf(formOf(resolveCreature("chick"), 1), 0.52);
const atBoard: Stand = { x: board.x - (board.w / 2 - 0.26), y: STEP.walker, z: board.z + 0.44, heading: AT_BOARD };
const atTv: Stand = { x: tv.seat.x, y: 0, z: tv.seat.z, heading: AT_TV };
const tints = tintsFor("#ffbe1a", "#f2a93b", false, 3);

function emitter(kind: "pen" | "pad", seed = 11, more: Partial<Emitter> = {}): Emitter {
  return { kind, seed, phase: seed / 40, speed: 1, since: -100, until: Infinity, build: chick, stand: kind === "pen" ? atBoard : atTv, board: { ...board, lines: 5 }, tv: { x: tv.x, z: tv.z }, tints, ...more };
}
/** Every bit one at work has out at a time. */
function out(e: Emitter, time: number, share = 1) {
  const all: { i: number; x: number; y: number; z: number; size: number; alpha: number; shape: number; turn: number; tint: number }[] = [];
  const o = spark();
  const slots = e.kind === "pen" ? SLOTS.pen : SLOTS.pad + SLOTS.console;
  for (let i = 0; i < slots; i++) if (sparkAt(e, i, time, share, EYE, o)) all.push({ i, ...o });
  return all;
}

describe("where the hands are", () => {
  it("holds its arms at the board and at its TV as the body's own motion says", () => {
    expect(HIP).toBe(RIG_HIP);
    const h = hold();
    for (const reach of [[1.5, 0.8], [0.4, 1.55], [1.75, 0.95]] as const) {
      for (let t = 0; t < 40; t += 0.137) {
        const d = desk(t, reach);
        deskHold(t, reach, h);
        expect([h.swing[0], h.out[0], h.swing[1], h.out[1], h.pitch, h.roll, h.yaw, h.rise, h.stretch]).toEqual([d.arms[0].swing, d.arms[0].out, d.arms[1].swing, d.arms[1].out, d.pitch, d.roll, d.yaw, d.rise, d.stretch]);
        const p = pad(t, reach);
        padHold(t, reach, h);
        expect([h.swing[0], h.out[0], h.swing[1], h.out[1], h.pitch, h.roll, h.yaw, h.rise, h.stretch]).toEqual([p.arms[0].swing, p.arms[0].out, p.arms[1].swing, p.arms[1].out, p.pitch, p.roll, p.yaw, p.rise, p.stretch]);
      }
    }
  });

  it("has the pen down only while a line is being written", () => {
    let down = 0;
    for (let t = 0; t < ROUND * 3; t += 0.01) {
      if (!penDown(t)) continue;
      down++;
      expect(writing(t)).toBe(1);
    }
    // Most of a round is writing, and a good stretch of it is not.
    expect(down / (ROUND * 300)).toBeGreaterThan(0.35);
    expect(down / (ROUND * 300)).toBeLessThan(0.6);
  });

  it("counts a thumb's beats where the thumb comes down", () => {
    for (const thumb of [0, 1] as const) {
      const [rate, start] = THUMBS[thumb];
      for (let t = 0.3; t < 30; t += 0.71) {
        const beat = thumbBeat(t, thumb);
        expect(beat).toBeLessThanOrEqual(t);
        expect(t - beat).toBeLessThan((Math.PI * 2) / rate + 1e-9);
        expect(Math.sin(beat * rate + start)).toBeCloseTo(1, 6);
      }
    }
  });

  const mats = makeMaterials();
  const world = new Vector3();
  /** A real body in the room, at its work for long enough to have taken up the pose. */
  function stood(ref: string, stage: number, stand: Stand, mood: { working?: boolean; gaming?: boolean }, time: number) {
    const pet = makePet(ref, stage, mats, 0.4);
    for (let t = time - 4; t < time; t += 0.05) pet.tick(t, { busy: false, hover: false, still: false, pace: 0, walked: 0, asleep: 0, down: !!mood.gaming, ...mood });
    pet.tick(time, { busy: false, hover: false, still: false, pace: 0, walked: 0, asleep: 0, down: !!mood.gaming, ...mood });
    pet.group.position.set(stand.x, stand.y, stand.z);
    pet.group.rotation.y = stand.heading;
    pet.group.scale.setScalar(ROOM_SIZE);
    pet.group.updateMatrixWorld(true);
    const form = formOf(resolveCreature(ref), stage);
    return { pet, build: buildOf(form, pet.height), t: (time + 0.4) * (form.tune?.speed ?? 1) };
  }
  const find = (root: Object3D, is: (m: Mesh) => boolean): Mesh[] => {
    const found: Mesh[] = [];
    root.traverse((o) => { if ((o as Mesh).isMesh && is(o as Mesh)) found.push(o as Mesh); });
    return found;
  };
  // The ten, and figures: ones that hang in the air, lean, are small, or keep their own time.
  const BODIES: [string, number][] = [["chick", 1], ["puppy", 2], ["kitten", 1], ["bunny", 2], ["penguin", 1], ["fox", 2], ["hamster", 1], ["owl", 2], ["lantern", 1], ["cumulus", 2], ["atom", 1], ["whisk", 2], ["nosey", 1], ["midge", 2]];

  it("finds the pen's tip where the body holds it, whatever the body", () => {
    const o = { x: 0, y: 0, z: 0 };
    for (const [ref, stage] of BODIES) {
      for (const time of [7.3, 11.9, 23.45]) {
        const { pet, build, t } = stood(ref, stage, atBoard, { working: true }, time);
        const nib = find(pet.group, (m) => m.position.y === 0.17 && m.scale.x === 0.02)[0]!;
        nib.getWorldPosition(world);
        nibAt(build, atBoard, t, o);
        // The body also breathes, which this leaves out: within a pen's width.
        expect(Math.hypot(o.x - world.x, o.y - world.y, o.z - world.z), `${ref} at ${time}`).toBeLessThan(0.02);
      }
    }
  });

  it("finds the pad's buttons where the body holds them, whatever the body", () => {
    const o = { x: 0, y: 0, z: 0 };
    for (const [ref, stage] of BODIES) {
      const { pet, build, t } = stood(ref, stage, atTv, { gaming: true }, 9.1);
      const knobs = find(pet.group, (m) => Math.abs(m.position.x) === 0.05 && m.position.y === 0.03);
      expect(knobs.length).toBe(2);
      for (const knob of knobs) {
        knob.getWorldPosition(world);
        knobAt(build, atTv, t, knob.position.x > 0 ? 0 : 1, o);
        expect(Math.hypot(o.x - world.x, o.y - world.y, o.z - world.z), ref).toBeLessThan(0.02);
      }
    }
  });
});

describe("bits off the pen", () => {
  const e = emitter("pen");
  const nib = { x: 0, y: 0, z: 0 };

  it("is the same every time, and differs from one hatchling to the next", () => {
    expect(out(e, 12.34)).toEqual(out(emitter("pen"), 12.34));
    let same = 0;
    for (let t = 0; t < 20; t += 0.5) if (JSON.stringify(out(e, t)) === JSON.stringify(out(emitter("pen", 12), t))) same++;
    expect(same).toBeLessThan(20);
    for (let k = 0; k < 200; k++) expect(rnd(k, k * 3, 7)).toBeGreaterThanOrEqual(0);
    const mean = Array.from({ length: 4000 }, (_, k) => rnd(5, k, 2)).reduce((a, b) => a + b, 0) / 4000;
    expect(mean).toBeGreaterThan(0.45);
    expect(mean).toBeLessThan(0.55);
  });

  it("come while it writes and stop while the pen is lowered and it looks round", () => {
    let writingBits = 0, pausedBits = 0, most = 0;
    for (let time = 0; time < ROUND * 4; time += 1 / 30) {
      const u = (((time + e.phase) % ROUND) + ROUND) % ROUND;
      const n = out(e, time).length;
      most = Math.max(most, n);
      if (u > 1 && u < 5.4) writingBits += n;
      // A moment after the pen is lifted the last have gone, and none come until it is down again.
      if (u > 5.6 + 0.8 && u < ROUND) pausedBits += n;
    }
    expect(writingBits).toBeGreaterThan(300);
    expect(pausedBits).toBe(0);
    expect(most).toBeLessThanOrEqual(SLOTS.pen);
    expect(most).toBeGreaterThan(3);
  });

  it("start at the pen's tip and stay small, brief and near it", () => {
    for (let time = 0; time < ROUND * 2; time += 1 / 60) {
      for (const b of out(e, time)) {
        expect(b.size).toBeLessThan(0.084);
        expect([DASH, SQUARE, PLUS]).toContain(b.shape);
        expect(b.alpha).toBeLessThanOrEqual(1);
        // Whenever it was born, the pen was within reach of here.
        let near = Infinity;
        for (let back = 0; back < 0.8; back += 0.02) {
          nibAt(e.build, e.stand, time + e.phase - back, nib);
          near = Math.min(near, Math.hypot(b.x - nib.x, b.y - nib.y, b.z - nib.z));
        }
        expect(near).toBeLessThan(0.3);
      }
    }
  });

  it("keep under the board's lines, or no more than a line over a pen that is up among them, and mostly to the hatchling's side", () => {
    const up = [Math.cos(ROOM_PITCH), -Math.sin(ROOM_PITCH)];
    const upBoard = (p: { y: number; z: number }) => (p.y - board.y) * up[0]! + (p.z - board.z) * up[1]!;
    for (const lines of [1, 5, 6, 9]) {
      const full = emitter("pen", 11, { board: { ...board, lines } });
      const top = underLines(full.board);
      let bodySide = 0, all = 0, under = 0;
      for (let time = 0; time < ROUND * 3; time += 1 / 30) {
        for (const b of out(full, time)) {
          const u = b.x - board.x;
          const v = (b.y - board.y) * up[0]! + (b.z - board.z) * up[1]!;
          // In front of the face, never in it.
          expect((b.y - board.y) * Math.sin(ROOM_PITCH) + (b.z - board.z) * Math.cos(ROOM_PITCH)).toBeGreaterThan(0.02);
          // The highest the pen has been while this bit can have been out.
          let pen = -Infinity;
          for (let back = 0; back < 0.8; back += 0.02) pen = Math.max(pen, upBoard(nibAt(full.build, full.stand, time + full.phase - back, nib)));
          if (Math.abs(u) < board.w / 2) expect(v + b.size / 2).toBeLessThan(Math.max(top, pen + OVER));
          if (pen + OVER < top) under++;
          all++;
          if (b.x < board.x - (board.w / 2 - 0.26) + 0.42) bodySide++;
        }
      }
      expect(all).toBeGreaterThan(50);
      expect(bodySide / all).toBeGreaterThan(0.9);
      // A board with one line has all the room there is: every bit keeps under it.
      if (lines === 1) expect(under).toBe(all);
    }
    // Six lines or more reach the same height: the board never shows more.
    expect(underLines({ h: 1.12, lines: 9 })).toBe(underLines({ h: 1.12, lines: 6 }));
    expect(underLines({ h: 1.12, lines: 2 })).toBeGreaterThan(underLines({ h: 1.12, lines: 5 }));
  });

  it("do not start before it has settled, and the last are gone a moment after it leaves", () => {
    const short = emitter("pen", 11, { since: 20, until: 31 });
    for (let time = 0; time < 20; time += 0.05) expect(out(short, time).length).toBe(0);
    let seen = 0;
    for (let time = 20; time < 31; time += 0.05) seen += out(short, time).length;
    expect(seen).toBeGreaterThan(20);
    for (let time = 31 + LONGEST; time < 45; time += 0.05) expect(out(short, time).length).toBe(0);
  });
});

describe("pixels at the TV", () => {
  const e = emitter("pad");

  it("are squares, from the pad's buttons and from the console", () => {
    const knob = { x: 0, y: 0, z: 0 };
    let pad = 0, box = 0;
    for (let time = 0; time < GAME_ROUND * 2; time += 1 / 60) {
      for (const b of out(e, time)) {
        expect(b.shape).toBe(SQUARE);
        expect(b.turn).toBe(0);
        expect(b.size).toBeLessThanOrEqual(0.066);
        if (b.i < SLOTS.pad) {
          pad++;
          let near = Infinity;
          for (let back = 0; back < 1; back += 0.02) {
            knobAt(e.build, e.stand, time + e.phase - back, (b.i & 1) as 0 | 1, knob);
            near = Math.min(near, Math.hypot(b.x - knob.x, Math.max(0, knob.y - b.y), b.z - knob.z));
          }
          // Up from a button, and out past that side of the body, which is between you and the pad.
          expect(near).toBeLessThan(0.36 * e.build.h * ROOM_SIZE + 0.06);
        } else {
          box++;
          expect(b.y).toBeGreaterThanOrEqual(CONSOLE.y);
          expect(b.z).toBeCloseTo(tv.z + CONSOLE.z, 6);
          expect(Math.abs(b.x - tv.x)).toBeGreaterThan(CONSOLE.half * 0.29);
        }
      }
    }
    expect(pad).toBeGreaterThan(200);
    expect(box).toBeGreaterThan(200);
  });

  it("come in pulses that keep time with its thumbs", () => {
    const o = spark();
    for (let i = 0; i < SLOTS.pad + SLOTS.console; i++) {
      const thumb = (i & 1) as 0 | 1;
      const late = i < SLOTS.pad ? 0 : 0.07;
      let was = true, births = 0;
      for (let time = 0; time < 12; time += 1 / 240) {
        const is = sparkAt(e, i, time, 1, EYE, o);
        if (is && !was) {
          births++;
          // Born as that thumb came down: a frame or so ago, not at any odd time.
          expect(time + e.phase - late - thumbBeat(time + e.phase - late, thumb)).toBeLessThan(0.03);
        }
        was = is;
      }
      expect(births).toBeGreaterThan(6);
    }
  });

  it("thin out as they rise", () => {
    let low = 0, high = 0;
    for (let time = 0; time < GAME_ROUND * 3; time += 1 / 30) {
      for (const b of out(e, time)) {
        if (b.i < SLOTS.pad) continue;
        if (b.y < CONSOLE.y + 0.12) low += b.alpha * b.size;
        else if (b.y > CONSOLE.y + 0.24) high += b.alpha * b.size;
      }
    }
    expect(high).toBeGreaterThan(0);
    expect(high).toBeLessThan(low * 0.5);
  });

  it("never come between you and the TV's picture, from near or from far", () => {
    for (const eye of [EYE, { y: 2.6, z: 13 }]) {
      for (const who of [chick, buildOf(formOf(resolveCreature("fox"), 4), 0.8)]) {
        const big = emitter("pad", 5, { build: who });
        const o = spark();
        let seen = 0;
        for (let time = 0; time < GAME_ROUND * 2; time += 1 / 30) {
          for (let i = 0; i < SLOTS.pad + SLOTS.console; i++) {
            if (!sparkAt(big, i, time, 1, eye, o)) continue;
            seen++;
            if (Math.abs(o.x - tv.x) < PICTURE.half - 0.03) expect(o.y + o.size / 2).toBeLessThan(underPicture(tv, eye, o.z));
          }
        }
        expect(seen).toBeGreaterThan(100);
      }
    }
    // The line of sight under the picture: lower the nearer the eye a bit is.
    expect(underPicture(tv, EYE, tv.z + PICTURE.z)).toBeCloseTo(PICTURE.y, 6);
    expect(underPicture(tv, EYE, tv.z + 1)).toBeGreaterThan(PICTURE.y);
  });
});

describe("a room of them", () => {
  it("shares out the bits so that many at work stay calm, inside the budget", () => {
    expect(shareFor(1)).toBe(1);
    expect(shareFor(2)).toBe(1);
    for (let n = 2; n < 20; n++) expect(shareFor(n + 1)).toBeLessThanOrEqual(shareFor(n));
    const data = buffers();
    expect(data.place.length).toBe(BUDGET * 4);
    const count = (list: Emitter[]) => {
      let most = 0, sum = 0, frames = 0;
      for (let time = 0; time < 30; time += 0.1) {
        const n = fill(list, time, shareFor(list.length), EYE, 1, data);
        most = Math.max(most, n);
        sum += n;
        frames++;
      }
      return { most, mean: sum / frames };
    };
    const one = count([emitter("pen", 3)]);
    const three = count([3, 4, 5].map((s) => emitter("pen", s)));
    const tvs = count(Array.from({ length: 8 }, (_, k) => emitter("pad", 20 + k)));
    const full = count([...Array.from({ length: 8 }, (_, k) => emitter("pad", 20 + k)), ...Array.from({ length: 8 }, (_, k) => emitter("pen", 40 + k))]);
    expect(one.most).toBeLessThanOrEqual(SLOTS.pen);
    // Three at the boards show well under three times what one does, and eight TVs a quarter of the budget at most.
    expect(three.mean).toBeLessThan(one.mean * 2.6);
    expect(tvs.mean).toBeLessThan(BUDGET / 4);
    expect(full.most).toBeLessThan(BUDGET / 2);
  });

  it("writes each bit out whole, and nothing when nobody works", () => {
    const data = buffers();
    expect(fill([], 5, 1, EYE, 1, data)).toBe(0);
    const e = emitter("pen", 3);
    let time = 0;
    while (!fill([e], time, 1, EYE, 1, data)) time += 0.05;
    const n = fill([e], time, 1, EYE, 0.5, data);
    const first = out(e, time)[0]!;
    expect(n).toBe(out(e, time).length);
    expect([...data.place.slice(0, 4)]).toEqual([first.x, first.y, first.z, first.size * 0.5].map(Math.fround));
    expect([...data.paint.slice(0, 3)]).toEqual(tints.slice(first.tint * 3, first.tint * 3 + 3).map(Math.fround));
    expect(data.paint[3]).toBeCloseTo(first.alpha * 0.5, 6);
    expect(data.form[0]).toBe(first.shape);
  });
});

describe("their colours", () => {
  const srgb = (c: number) => (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055);
  const hex = (r: number, g: number, b: number) => `#${[r, g, b].map((c) => Math.round(srgb(c) * 255).toString(16).padStart(2, "0")).join("")}`;

  it("are never grey: full colour by day and by night, whatever the body and the accent", () => {
    const owns = [null, "#ffffff", "#2b2b30", "#8a8a8a", "#ffbe1a", "#3d6bff", "#f2489b", "#21c26b", "#14b8b0", "not a colour"];
    const accents = ["#f2a93b", "#777777", "#ffffff", "#4d6bfa", "#000000", "#e8ff3a"];
    for (const own of owns) for (const accent of accents) for (const dark of [false, true]) {
      const t = tintsFor(own, accent, dark, 5);
      expect(t.length).toBe(9);
      for (let k = 0; k < 9; k += 3) {
        const [, s, l] = hsl(hex(t[k]!, t[k + 1]!, t[k + 2]!))!;
        expect(s, `${own} ${accent} ${dark}`).toBeGreaterThan(0.9);
        const y = brightness(t[k]!, t[k + 1]!, t[k + 2]!);
        // Deep enough to read on white by day, light enough to glow on ink by night, and never white or black.
        if (dark) expect(y).toBeGreaterThan(0.25);
        else expect(y).toBeLessThan(0.4);
        expect(l).toBeGreaterThan(0.28);
        expect(l).toBeLessThan(0.82);
      }
    }
  });

  it("take the hatchling's own colour first and the egg's accent second", () => {
    const hueOf = (t: number[], k: number) => hsl(hex(t[k]!, t[k + 1]!, t[k + 2]!))![0];
    const t = tintsFor("#3d6bff", "#21c26b", true, 1);
    expect(hueOf(t, 0)).toBeCloseTo(hsl("#3d6bff")![0], 1);
    expect(hueOf(t, 3)).toBeCloseTo(hsl("#21c26b")![0], 1);
    // One with no colour of its own takes the accent's.
    expect(hueOf(tintsFor("#ffffff", "#21c26b", true, 1), 0)).toBeCloseTo(hsl("#21c26b")![0], 1);
    expect(ownColour(["#ffffff", "#ffbe1a", "#2b2b30"])).toBe("#ffbe1a");
    expect(ownColour(["#ffffff", "#f4f4f4"])).toBeNull();
    expect(ownColour(formOf(resolveCreature("chick"), 1).parts.map((p) => p.color))).not.toBeNull();
  });
});
