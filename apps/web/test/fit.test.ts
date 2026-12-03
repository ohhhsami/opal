import { describe, expect, it } from "vitest";
import { findEyes } from "../src/wisp/eyes.ts";
import { colours, depth, fit, type Picture } from "../src/wisp/fit.ts";
import { fittedPet } from "../src/wisp/pets.ts";
import { BALLS } from "../src/wisp/shapes.ts";

const N = 96;
type Rgb = readonly [number, number, number];
const BODY: Rgb = [61, 107, 255], BELLY: Rgb = [255, 224, 150], DARK: Rgb = [20, 16, 40], HAT: Rgb = [255, 77, 94];

/** A picture drawn by hand: discs and boxes, later ones over earlier ones. */
function drawing(): { disc: (x: number, y: number, r: number, c: Rgb) => void; box: (x0: number, y0: number, x1: number, y1: number, c: Rgb) => void; ring: (x: number, y: number, r: number, wide: number, c: Rgb) => void; picture: (eyes?: Picture["eyes"]) => Picture; rgba: Uint8ClampedArray } {
  const rgba = new Uint8ClampedArray(N * N * 4);
  const put = (i: number, c: Rgb): void => rgba.set([...c, 255], i * 4);
  const each = (inside: (x: number, y: number) => boolean, c: Rgb): void => { for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) if (inside(x, y)) put(y * N + x, c); };
  return {
    rgba,
    disc: (x, y, r, c) => each((u, v) => (u - x) ** 2 + (v - y) ** 2 <= r * r, c),
    box: (x0, y0, x1, y1, c) => each((u, v) => u >= x0 && u <= x1 && v >= y0 && v <= y1, c),
    ring: (x, y, r, wide, c) => each((u, v) => Math.abs(Math.hypot(u - x, v - y) - r) <= wide / 2, c),
    picture: (eyes = null) => ({ rgba, size: N, span: 1.5, floor: 0.02, eyes }),
  };
}

/** A round creature with a belly, two feet and two eyes drawn on it. */
function round(eyes = true) {
  const d = drawing();
  d.disc(48, 50, 26, BODY);
  d.disc(38, 80, 6, BODY);
  d.disc(58, 80, 6, BODY);
  d.disc(48, 60, 12, BELLY);
  if (eyes) { d.disc(40, 40, 2.6, DARK); d.disc(56, 40, 2.6, DARK); }
  return d;
}

const near = (hex: string, c: Rgb, by = 40): boolean => [1, 3, 5].every((at, i) => Math.abs(parseInt(hex.slice(at, at + 2), 16) - c[i]!) <= by);
const mask = (rgba: ArrayLike<number>): Uint8Array => Uint8Array.from({ length: N * N }, (_, i) => (rgba[i * 4 + 3]! > 110 ? 1 : 0));

describe("a cursor fitted from a picture", () => {
  it("fills the outline with no more balls than a cursor has, inside the cursor's square, stood on its feet", () => {
    const f = fit(round().picture())!;
    expect(f.balls.length).toBeGreaterThan(3);
    expect(f.balls.length).toBeLessThanOrEqual(BALLS);
    const base = f.balls.slice(1).filter((b) => !b.over);
    const top = Math.min(...base.map((b) => b.y - b.r)), foot = Math.max(...base.map((b) => b.y + b.r));
    const left = Math.min(...base.map((b) => b.x - b.r)), right = Math.max(...base.map((b) => b.x + b.r));
    expect(foot).toBeCloseTo(0.92, 2);
    expect(foot - top).toBeLessThanOrEqual(1.9 + 1e-6);
    expect(right - left).toBeLessThanOrEqual(1.7 + 1e-6);
    // About its own middle.
    expect(Math.abs(left + right)).toBeLessThan(0.1);
  });

  it("keeps the feet: small parts come before slivers of the big one", () => {
    const f = fit(round().picture())!;
    const base = f.balls.filter((b) => !b.over);
    const low = base.filter((b) => b.y > 0.6 && b.r < 0.3);
    expect(low.some((b) => b.x < -0.1)).toBe(true);
    expect(low.some((b) => b.x > 0.1)).toBe(true);
  });

  it("lays a colour that differs over the body, with an edge of its own", () => {
    const f = fit(round().picture())!;
    const belly = f.balls.filter((b) => b.over && near(b.c, BELLY));
    expect(belly.length).toBeGreaterThan(0);
    expect(f.balls.filter((b) => !b.over && near(b.c, BODY)).length).toBeGreaterThan(2);
    // The eyes are drawn, never fitted as patches.
    expect(f.balls.some((b) => near(b.c, DARK, 30))).toBe(false);
  });

  it("finds eyes drawn on it, and puts the face on a ball of its own between them", () => {
    const f = fit(round().picture())!;
    expect(f.eye).not.toBeNull();
    const [x, y, r] = f.eye!;
    const face = f.balls[0]!;
    expect(face.x).toBeCloseTo(0, 1);
    expect(face.move).toBe("head");
    // The eyes are apart, level with the face ball, and big enough to see.
    expect(x * face.r).toBeGreaterThan(0.1);
    expect(Math.abs(y)).toBeLessThan(0.5);
    expect(r * face.r).toBeGreaterThanOrEqual(0.06);
    expect(r * face.r).toBeLessThanOrEqual(0.09 + 1e-6);
  });

  it("takes the eyes a creature says it has over looking for them", () => {
    const d = round(false);
    // In the picture's own units: the middle is x 0, y is up from the floor.
    const f = fit(d.picture({ x: 0.125, y: 0.84, r: 0.04 }))!;
    expect(f.eye).not.toBeNull();
    const s = 1.9 / ((26 + 36 + 6) / (N / 1.5));
    expect(f.eye![0] * f.balls[0]!.r).toBeCloseTo(0.125 * Math.min(s, 1.7 / (52 / (N / 1.5))), 1);
  });

  it("makes up no eyes for one that has none", () => {
    const f = fit(round(false).picture())!;
    expect(f.eye).toBeNull();
    const pet = fittedPet(f);
    expect(pet.look.bare).toBe(true);
    expect(pet.look.blush).toBe(0);
  });

  it("fits one drawn in line as what its line goes round", () => {
    const d = drawing();
    d.ring(48, 48, 28, 2.4, HAT);
    const f = fit(d.picture())!;
    const base = f.balls.filter((b) => !b.over);
    // The middle of it is covered, in a pale of the line's colour.
    const mid = base.filter((b) => Math.hypot(b.x, b.y - (0.92 - 0.95)) < b.r);
    expect(mid.length).toBeGreaterThan(0);
    expect(parseInt(mid[0]!.c.slice(1, 3), 16)).toBeGreaterThan(230);
    expect(parseInt(mid[0]!.c.slice(3, 5), 16)).toBeGreaterThan(200);
  });

  it("tints white, so a white creature shows on a white page", () => {
    const d = drawing();
    d.disc(48, 48, 26, [255, 255, 255]);
    d.disc(48, 30, 9, HAT);
    const f = fit(d.picture())!;
    const pale = f.balls.filter((b) => parseInt(b.c.slice(1, 3), 16) > 200 && parseInt(b.c.slice(5, 7), 16) > 200);
    expect(pale.length).toBeGreaterThan(0);
    for (const b of pale) expect(b.c).not.toBe("#ffffff");
  });

  it("gives nothing for a picture with nothing in it", () => {
    expect(fit(drawing().picture())).toBeNull();
    const d = drawing();
    d.disc(48, 48, 2, BODY);
    expect(fit(d.picture())).toBeNull();
  });

  it("is the same every time for the same picture", () => {
    expect(fit(round().picture())).toEqual(fit(round().picture()));
  });

  it("becomes a creature the cursor can rest as", () => {
    const pet = fittedPet(fit(round().picture())!);
    const out = new Float32Array(BALLS * 3);
    pet.shape.body(0, out);
    for (let i = 0; i < BALLS; i++) { expect(Number.isFinite(out[i * 3]!)).toBe(true); expect(out[i * 3 + 2]!).toBeGreaterThan(0); }
    expect(pet.look.paint).toHaveLength(BALLS * 4);
    // Laid-over colour is told to the shader by a weight below nothing.
    expect(Array.from(pet.look.paint).some((v, i) => i % 4 === 3 && v < 0)).toBe(true);
    expect(pet.look.bare).toBe(false);
  });
});

describe("the parts of the fit", () => {
  it("measures how deep inside a shape each pixel is", () => {
    const d = drawing();
    d.box(20, 20, 59, 59, BODY);
    const deep = depth(mask(d.rgba), N);
    expect(deep[0]).toBe(0);
    expect(deep[20 * N + 20]).toBe(1);
    expect(deep[40 * N + 40]).toBeGreaterThanOrEqual(19);
    expect(deep[40 * N + 40]).toBeLessThanOrEqual(21);
  });

  it("reads the few colours a picture is made of, and takes a shade for the colour it is a shade of", () => {
    const d = round();
    d.disc(30, 50, 5, [BODY[0] + 14, BODY[1] + 12, BODY[2] - 16]);
    const { list, of } = colours(d.rgba, mask(d.rgba), N);
    expect(list).toHaveLength(3);
    expect(near(`#${list[0]!.map((v) => Math.round(v).toString(16).padStart(2, "0")).join("")}`, BODY, 12)).toBe(true);
    expect(of[50 * N + 30]).toBe(0);
    expect(of[0]).toBe(255);
  });
});

describe("eyes looked for in a picture", () => {
  const look = (d: ReturnType<typeof drawing>) => { const on = mask(d.rgba); const { list, of } = colours(d.rgba, on, N); return findEyes(d.rgba, on, of, list, N); };

  it("finds two dark marks side by side", () => {
    const eyes = look(round())!;
    expect(eyes.mid).toBeCloseTo(48, 0);
    expect(eyes.x).toBeCloseTo(8, 0);
    expect(eyes.y).toBeCloseTo(40, 0);
    expect(eyes.r).toBeGreaterThan(1.5);
    expect(eyes.r).toBeLessThan(4);
  });

  it("finds light eyes on a dark creature", () => {
    const d = drawing();
    d.disc(48, 50, 26, DARK);
    d.disc(40, 42, 3, [255, 255, 255]);
    d.disc(56, 42, 3, [255, 255, 255]);
    expect(look(d)).not.toBeNull();
  });

  it("takes no single mark, no pair at two heights, and none off to one side", () => {
    const one = round(false);
    one.disc(48, 40, 2.6, DARK);
    expect(look(one)).toBeNull();
    const steps = round(false);
    steps.disc(40, 36, 2.6, DARK); steps.disc(56, 48, 2.6, DARK);
    expect(look(steps)).toBeNull();
    const side = round(false);
    side.disc(60, 44, 2.2, DARK); side.disc(68, 44, 2.2, DARK);
    expect(look(side)).toBeNull();
  });

  it("takes no marks that hang off the edge of it", () => {
    const d = round(false);
    d.disc(23, 50, 2.6, DARK); d.disc(73, 50, 2.6, DARK);
    expect(look(d)).toBeNull();
  });
});
