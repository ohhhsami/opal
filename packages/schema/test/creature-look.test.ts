import { describe, expect, it } from "vitest";
import { checkLook, clampLook, CREATURE_LOOKS, FLAT_SHAPES, BLOB_LIMITS, HAIR_LIMITS, LOOK_DEFAULTS, LOOK_LIMITS, SCRIBBLE_KINDS, SCRIBBLE_LIMITS, TEXT_LIMITS } from "../src/creature-look.ts";

describe("clampLook", () => {
  it("makes a whole look out of nothing, and never refuses", () => {
    for (const raw of [undefined, null, 7, "outline", [], { style: 3 }, { line: "red", fill: [], flats: {} }]) {
      const look = clampLook(raw);
      expect(CREATURE_LOOKS).toContain(look.style);
      expect(look.style).toBe("felt");
      expect(look.line).toEqual({ color: LOOK_DEFAULTS.line, weight: LOOK_DEFAULTS.weight });
      expect(look.fill.shade).toBe(LOOK_DEFAULTS.shade);
      expect(look.flats).toEqual([]);
    }
  });

  it("keeps a look that is already right exactly as written", () => {
    const written = clampLook({
      style: "outline",
      line: { color: "#22aaff", weight: 1.5 },
      fill: { shade: 0 },
      flats: [{ at: "head", shape: "ring", hole: 0.7, pos: [0, 1.1, 0], size: [0.4, 0.4], facing: "up", color: "#ffe066", spin: 0.2, marks: [{ shape: "disc", pos: [0.1, 0], size: [0.05, 0.05], color: "#2a1b3d" }] }],
    });
    expect(clampLook(written)).toEqual(written);
    expect(checkLook(written).fixed).toEqual([]);
    expect(written.flats[0]).toMatchObject({ at: "head", shape: "ring", hole: 0.7, facing: "up", line: true, thick: LOOK_DEFAULTS.thick, turn: 0, tilt: [0, 0], sway: [0, 0, 0] });
  });

  it("brings numbers into range and says so", () => {
    const { look, fixed } = checkLook({ style: "outline", line: { weight: 40 }, fill: { shade: -2 }, flats: [{ shape: "disc", size: [90, 0], pos: [0, 12, 0], thick: 5, spin: 40, turn: 1000 }] });
    expect(look.line.weight).toBe(3);
    expect(look.fill.shade).toBe(0);
    const flat = look.flats[0]!;
    expect(flat.size).toEqual([3, 0.01]);
    expect(flat.pos).toEqual([0, 3, 0]);
    expect(flat.thick).toBe(1);
    expect(flat.spin).toBe(2);
    expect(flat.turn).toBe(360);
    expect(fixed.some((f) => f.startsWith("look.line.weight"))).toBe(true);
    expect(fixed.some((f) => f.startsWith("look.flats[0].size"))).toBe(true);
  });

  it("takes one number for a size, and says so when a place is not numbers", () => {
    expect(clampLook({ flats: [{ size: 0.4 }] }).flats[0]!.size).toEqual([0.4, 0.4]);
    const { look, fixed } = checkLook({ flats: [{ pos: "high", size: [0.2] }] });
    expect(look.flats[0]!.pos).toEqual([0, 0, 0]);
    expect(look.flats[0]!.size).toEqual([0.2, 0.3]);
    expect(fixed).toEqual(["look.flats[0].pos: not 3 numbers, 0 used"]);
  });

  it("takes only colours it can read, and writes them one way", () => {
    expect(clampLook({ line: { color: "#F40" } }).line.color).toBe("#ff4400");
    expect(clampLook({ line: { color: "#AaBbCc" } }).line.color).toBe("#aabbcc");
    for (const bad of ["red", "#12", "rgb(1,2,3)", 5, null]) expect(clampLook({ line: { color: bad } }).line.color).toBe(LOOK_DEFAULTS.line);
    const { fixed } = checkLook({ line: { color: "tomato" } });
    expect(fixed).toHaveLength(1);
  });

  it("cuts lists that are too long", () => {
    const flats = Array.from({ length: 40 }, () => ({ shape: "box", marks: Array.from({ length: 60 }, () => ({ shape: "disc" })) }));
    const { look, fixed } = checkLook({ flats });
    expect(look.flats).toHaveLength(LOOK_LIMITS.flats);
    expect(look.flats[0]!.marks).toHaveLength(LOOK_LIMITS.marks);
    expect(fixed.length).toBeGreaterThan(0);
    expect(fixed.length).toBeLessThanOrEqual(24);
  });

  it("gives every shape what it needs to be drawn and nothing else", () => {
    for (const shape of FLAT_SHAPES) {
      const flat = clampLook({ flats: [{ shape }] }).flats[0]!;
      expect(flat.shape).toBe(shape);
      expect(flat.round !== undefined).toBe(shape === "box");
      expect(flat.hole !== undefined).toBe(shape === "ring" || shape === "arc" || shape === "star");
      expect(flat.sweep !== undefined).toBe(shape === "arc");
      expect(flat.points !== undefined).toBe(shape === "star");
      expect(flat.path !== undefined).toBe(shape === "poly");
      expect(flat.rows !== undefined).toBe(shape === "pixels" || shape === "text");
      expect(flat.bold !== undefined).toBe(shape === "text" || shape === "scribble");
      for (const key of ["scribble", "laps", "pens", "wild", "seed", "boil"] as const) expect(flat[key] !== undefined, key).toBe(shape === "scribble");
    }
    expect(clampLook({ flats: [{ shape: "blob" }] }).flats[0]!.shape).toBe("disc");
  });

  it("makes a shape of your own drawable", () => {
    expect(clampLook({ flats: [{ shape: "poly", path: [[0, 0]] }] }).flats[0]!.path).toHaveLength(3);
    const long = Array.from({ length: 80 }, (_, i) => [Math.cos(i), Math.sin(i) * 9]);
    const path = clampLook({ flats: [{ shape: "poly", path: long }] }).flats[0]!.path!;
    expect(path).toHaveLength(LOOK_LIMITS.path);
    expect(path.every(([x, y]) => Math.abs(x) <= 1 && Math.abs(y) <= 1)).toBe(true);
  });

  it("makes a picture in squares drawable", () => {
    const flat = clampLook({ flats: [{ shape: "pixels", rows: ["x.x", 5, "y".repeat(40), ...Array.from({ length: 30 }, () => "x")], inks: { x: "#f00", y: "nope", long: "#00f", ".": "#0f0" } }] }).flats[0]!;
    expect(flat.rows).toHaveLength(LOOK_LIMITS.grid);
    expect(flat.rows![1]).toBe("");
    expect(flat.rows![2]).toHaveLength(LOOK_LIMITS.grid);
    expect(flat.inks).toEqual({ x: "#ff0000", y: LOOK_DEFAULTS.ink });
    expect(clampLook({ flats: [{ shape: "pixels", rows: ["...", "   "] }] }).flats[0]!.rows).toEqual(["x"]);
  });

  it("hangs a part only where a creature has somewhere", () => {
    expect(clampLook({ flats: [{ at: "head" }] }).flats[0]!.at).toBe("head");
    expect(clampLook({ flats: [{ at: "the moon!" }] }).flats[0]!.at).toBe("body");
    expect(clampLook({ flats: [{ at: "hat" }] }, ["root", "body", "head"]).flats[0]!.at).toBe("body");
    expect(clampLook({ flats: [{ at: "head" }] }, ["root", "body", "head"]).flats[0]!.at).toBe("head");
  });

  it("keeps a trail only when it has copies", () => {
    expect(clampLook({ flats: [{ trail: { count: 0 } }] }).flats[0]!.trail).toBeUndefined();
    expect(clampLook({ flats: [{ trail: { count: 99, step: [0, 0, -9], shrink: 3 } }] }).flats[0]!.trail).toEqual({ count: LOOK_LIMITS.trail, step: [0, 0, -1], shrink: 1.2 });
    expect(clampLook({ flats: [{ line: false }] }).flats[0]!.line).toBe(false);
  });
});

describe("the experimental parts", () => {
  it("keeps sprites, voxels, tumbling and upright parts, bare bodies and swarms as written", () => {
    const written = clampLook({
      style: "outline",
      bare: true,
      flats: [
        { shape: "pixels", rows: ["x.", ".x"], frames: [[".x", "x."]], fps: 4, facing: "upright", inks: { x: "#ff0000" } },
        { shape: "voxels", layers: [["xx"], ["x."]], inks: { x: "#00ff00" } },
        { shape: "ring", tumble: [0.3, 0, -0.2] },
      ],
      swarms: [{ kind: "orbit", count: 3, rings: 3, tilt: 60, reach: [0.5, 0.5, 0.5], colours: ["#ffd84d"] }, { kind: "flock", count: 120, flap: 0.8, shape: "poly", path: [[-1, 0], [0, -1], [1, 0]] }],
    });
    expect(clampLook(written)).toEqual(written);
    expect(checkLook(written).fixed).toEqual([]);
    expect(written.bare).toBe(true);
    expect(written.flats[0]!.frames).toEqual([[".x", "x."]]);
    expect(written.flats[1]!.layers).toEqual([["xx"], ["x."]]);
    expect(written.flats[2]!.tumble).toEqual([0.3, 0, -0.2]);
    expect(written.swarms!.map((s) => s.kind)).toEqual(["orbit", "flock"]);
  });

  it("brings swarms and the rest into range and says so", () => {
    const { look, fixed } = checkLook({ swarms: [{ kind: "boids", count: 9999, shape: "voxels", rings: 40, colours: ["red", "#fff", 1, 2, 3, 4, 5, 6] }, {}, {}, {}, {}], flats: [{ shape: "voxels", layers: [["..."]] }, { tumble: [0, 0, 0] }, { shape: "pixels", frames: Array(20).fill(["x"]), fps: 200 }] });
    const s = look.swarms![0]!;
    expect(look.swarms).toHaveLength(LOOK_LIMITS.swarms);
    expect(s.kind).toBe("drift");
    expect(s.count).toBe(LOOK_LIMITS.motes);
    expect(s.shape).toBe("pixels");
    expect(s.rings).toBe(6);
    expect(s.colours).toHaveLength(LOOK_LIMITS.colours);
    expect(look.flats[0]!.layers).toEqual([["x"]]);
    expect(look.flats[1]!.tumble).toBeUndefined();
    expect(look.flats[2]!.frames).toHaveLength(LOOK_LIMITS.frames - 1);
    expect(look.flats[2]!.fps).toBe(24);
    for (const what of ["swarms[0].kind", "swarms[0].count", "swarms[0].shape", "swarms[0].colours[0]", "flats[0].layers", "flats[2].fps"]) expect(fixed.some((f) => f.startsWith(`look.${what}`)), what).toBe(true);
  });

  it("says nothing of swarms or bareness when there are none", () => {
    const look = clampLook({ style: "outline", bare: false, swarms: [] });
    expect("bare" in look).toBe(false);
    expect("swarms" in look).toBe(false);
    expect("hair" in look).toBe(false);
  });

  it("keeps hair as written", () => {
    const hair = { at: "head", pos: [0, 0.66, 0], r: 0.27, count: 20, turn: 0, cover: 250, rise: 35, length: 1.2, width: 0.05, taper: 0.4, colours: ["#ffb020", "#ffc94d"], lift: 0, curl: 0.3, stiff: 0.05, line: true };
    const { look, fixed } = checkLook({ style: "outline", hair: [hair] });
    expect(fixed).toEqual([]);
    expect(look.hair).toEqual([hair]);
  });

  it("brings hair into range and says so", () => {
    const { look, fixed } = checkLook({ hair: [{ at: "elbow", count: 500, length: 9, stiff: -1, colours: ["gold"] }, {}, {}, {}, {}] }, ["root", "body", "head"]);
    const h = look.hair![0]!;
    expect(look.hair).toHaveLength(HAIR_LIMITS.sets);
    expect(h.at).toBe("head");
    expect(h.count).toBe(HAIR_LIMITS.locks);
    expect(h.length).toBe(3);
    expect(h.stiff).toBe(0);
    expect(h.colours).toEqual([LOOK_DEFAULTS.ink]);
    for (const what of ["hair[0].at", "hair[0].count", "hair[0].length", "hair[0].stiff", "hair[0].colours[0]", "hair"]) expect(fixed.some((f) => f.startsWith(`look.${what}`)), what).toBe(true);
  });

  it("keeps blobs as written, and brings them into range", () => {
    const blob = { kind: "drip", at: "body", pos: [0, 0.4, 0], count: 8, size: 0.2, colours: ["#2f7bff"], reach: [0.2, 0.35, 0.15], speed: 0.7, melt: 0.6, line: true };
    expect(checkLook({ style: "outline", blobs: [blob] })).toEqual({ look: expect.objectContaining({ blobs: [blob] }), fixed: [] });
    const { look, fixed } = checkLook({ blobs: [{ kind: "lava", count: 99, size: 5, melt: 3 }, {}, {}, {}] });
    expect(look.blobs).toHaveLength(BLOB_LIMITS.sets);
    expect(look.blobs![0]).toMatchObject({ kind: "drift", count: BLOB_LIMITS.balls, size: 0.6, melt: 1 });
    for (const what of ["blobs[0].kind", "blobs[0].count", "blobs[0].size", "blobs[0].melt", "blobs"]) expect(fixed.some((f) => f.startsWith(`look.${what}`)), what).toBe(true);
  });
});

describe("text", () => {
  it("keeps letters as written: lines, pictures in turn, colour by character and by place", () => {
    const written = clampLook({
      style: "outline",
      flats: [{ shape: "text", rows: ["^-^", "/|\\"], frames: [["-_-", " . "]], fps: 2, bold: 1.5, tints: ["a a", "bbb"], inks: { a: "#ff3da5", ".": "#3d6bff" }, line: false }],
      swarms: [{ kind: "rise", shape: "text", rows: ["01"], speed: -1.2 }],
    });
    expect(clampLook(written)).toEqual(written);
    expect(checkLook(written).fixed).toEqual([]);
    const flat = written.flats[0]!;
    expect(flat.rows).toEqual(["^-^", "/|\\"]);
    expect(flat.frames).toEqual([["-_-", " . "]]);
    expect(flat.inks).toEqual({ a: "#ff3da5", ".": "#3d6bff" });
    expect(flat.tints).toEqual(["a a", "bbb"]);
    expect(flat.bold).toBe(1.5);
    // A swarm of letters keeps its shape, and may run backwards: digits that fall.
    expect(written.swarms![0]!.shape).toBe("text");
    expect(written.swarms![0]!.speed).toBe(-1.2);
  });

  it("brings letters into range and says so", () => {
    const { look, fixed } = checkLook({ flats: [
      { shape: "text", rows: ["caf\u00e9 \u30c4", 7, "x".repeat(60), ...Array.from({ length: 40 }, () => "y")], bold: 9, frames: Array(20).fill(["a"]), fps: 99 },
      { shape: "text", rows: ["   ", ""] },
      { shape: "text" },
    ] });
    const [a, b, c] = look.flats;
    expect(a!.rows).toHaveLength(TEXT_LIMITS.lines);
    expect(a!.rows![0]).toBe("caf? ?");
    expect(a!.rows![1]).toBe("");
    expect(a!.rows![2]).toHaveLength(TEXT_LIMITS.chars);
    expect(a!.bold).toBe(2);
    expect(a!.frames).toHaveLength(TEXT_LIMITS.frames - 1);
    expect(a!.fps).toBe(24);
    expect(b!.rows).toEqual(["?"]);
    expect(c!.rows).toEqual(["?"]);
    expect(c!.bold).toBe(1);
    for (const what of ["flats[0].rows", "flats[0].bold", "flats[0].frames", "flats[0].fps", "flats[1].rows"]) expect(fixed.some((f) => f.startsWith(`look.${what}`)), what).toBe(true);
  });
});

describe("scribbles", () => {
  it("keeps a scribble as written: what the pen does, its colours in turn, its pictures", () => {
    const written = clampLook({
      style: "outline",
      flats: [
        { shape: "scribble", scribble: "twister", laps: 11, pens: ["#3d6bff", "#ff3da5"], bold: 1.2, wild: 0.55, seed: 7, boil: 8, fps: 12, roll: true, line: false, facing: "upright", marks: [{ shape: "scribble", scribble: "wave" }] },
        { shape: "scribble" },
      ],
      swarms: [{ kind: "flock", shape: "scribble", scribble: "ball", laps: 3, bold: 0.3 }],
    });
    expect(clampLook(written)).toEqual(written);
    expect(checkLook(written).fixed).toEqual([]);
    const [a, b] = written.flats;
    expect([a!.scribble, a!.laps, a!.pens, a!.bold, a!.wild, a!.seed, a!.boil, a!.fps, a!.roll]).toEqual(["twister", 11, ["#3d6bff", "#ff3da5"], 1.2, 0.55, 7, 8, 12, true]);
    expect(a!.marks[0]!.scribble).toBe("wave");
    // Said as little as can be, it is ovals in the part's own colour, drawn once.
    expect([b!.scribble, b!.laps, b!.pens, b!.bold, b!.wild, b!.seed, b!.boil, b!.roll]).toEqual(["loops", 7, [], 1, 0.5, 0, 1, undefined]);
    expect(written.swarms![0]!.scribble).toBe("ball");
    for (const kind of SCRIBBLE_KINDS) expect(clampLook({ flats: [{ shape: "scribble", scribble: kind }] }).flats[0]!.scribble).toBe(kind);
  });

  it("brings a scribble into range and says so", () => {
    const { look, fixed } = checkLook({ flats: [{ shape: "scribble", scribble: "knot", laps: 400, pens: ["#f00", "red", ...Array(9).fill("#00f")], bold: 40, wild: -3, seed: 1e9, boil: 60, fps: 0, roll: "yes" }] });
    const flat = look.flats[0]!;
    expect(flat.scribble).toBe("loops");
    expect(flat.laps).toBe(SCRIBBLE_LIMITS.laps);
    expect(flat.pens).toHaveLength(SCRIBBLE_LIMITS.pens);
    expect(flat.pens!.slice(0, 2)).toEqual(["#ff0000", LOOK_DEFAULTS.ink]);
    expect([flat.bold, flat.wild, flat.seed, flat.boil, flat.fps, flat.roll]).toEqual([4, 0, SCRIBBLE_LIMITS.seed, SCRIBBLE_LIMITS.boil, 0.25, undefined]);
    expect(fixed.length).toBeGreaterThanOrEqual(8);
  });
});
