// A hatchling's cursor at rest is the hatchling itself: the same balls, gathered into its creature, wearing its
// colours, with a face. When it goes to work the balls let go and pour into the shape of what it is doing.
// The ten are written here by hand. Every other creature is fitted from a picture of it (fit.ts, fitted.ts), and
// until its picture is drawn it is a round body in its own colours.
import { packs, resolveCreature, type Species } from "@egg/shell";
import { CRISP, type Fit } from "./fit.ts";
import { type Look, rgb } from "./gl.ts";
import { BALLS, type Shape } from "./shapes.ts";

/** x, y, radius in the cursor's square (y down), a colour, how strongly the colour holds, and what moves it. */
type Ball = { x: number; y: number; r: number; c: string; w?: number; /** Laid over the rest, with an edge. */ over?: boolean; move?: "head" | "tail" | "ear" };
type Spec = {
  coat: string; belly: string; feet: string; arm?: string; wide?: number;
  parts: Ball[];
  eye?: readonly [number, number, number];
  /** Half width and half height of the beak or nose in the cursor's square, how far below the middle of the head it sits, and its colour. */
  snout: readonly [number, number, number]; snoutColour: string;
};
export type WispPet = { shape: Shape; look: Look };

/** How firmly a colour laid over the rest holds (gl.ts). */
const LAID = 40;
const CREAM = "#FFF5E4", WHITE = "#FFFFFF", NOSE = "#4A2A3A", PINK = "#FF7F96";
const HEAD_Y = -0.3;
const both = (x: number, y: number, r: number, c: string, rest: Partial<Ball> = {}): Ball[] => [{ x, y, r, c, ...rest }, { x: -x, y, r, c, ...rest }];
const head = (b: Ball[]): Ball[] => b.map((x) => ({ ...x, move: x.move ?? "head" }));
/** A pointed ear on each side: three balls from its root at (x, y) to its tip, narrowing. */
const ear = (x: number, y: number, tx: number, ty: number, r: number, c: string): Ball[] =>
  [0, 0.5, 1].flatMap((k, i) => both(x + (tx - x) * k, y + (ty - y) * k, r * [1, 0.68, 0.38][i]!, c, { move: "ear" }));
/** A tail of a few balls, so it reads as one curve. */
const tail = (pts: [number, number, number][], c: string): Ball[] => pts.map(([x, y, r]) => ({ x, y, r, c, move: "tail" }));

const SPECS: Record<Species, Spec> = {
  chick: { coat: "#FFD338", belly: "#FFEC9A", feet: "#FF8B1F", arm: "#FFBE1A", parts: head([{ x: 0, y: -0.9, r: 0.09, c: "#FFD338" }, { x: 0.11, y: -0.84, r: 0.07, c: "#FFD338" }]), snout: [0.2, 0.12, 0.36], snoutColour: "#FF8B1F" },
  duckling: { coat: "#FFE14D", belly: "#FFF3B0", feet: "#FF9A2E", arm: "#FFCF1F", parts: [...head([{ x: 0.04, y: -0.9, r: 0.08, c: "#FFE14D" }]), { x: -0.46, y: 0.5, r: 0.13, c: "#FFE14D", move: "tail" }], snout: [0.3, 0.11, 0.38], snoutColour: "#FF9A2E" },
  penguin: { coat: "#3348D6", belly: WHITE, feet: "#FFA41F", wide: 0.4, parts: [{ x: 0, y: 0.4, r: 0.24, c: WHITE, w: 7 }, ...head(both(0.2, -0.24, 0.25, WHITE, { w: 6 }))], snout: [0.14, 0.1, 0.36], snoutColour: "#FFA41F" },
  owl: { coat: "#9A7BFF", belly: CREAM, feet: "#FFB52E", arm: "#7655EA", wide: 0.4, parts: head([...both(0.36, -0.76, 0.13, "#9A7BFF", { move: "ear" }), ...both(0.45, -0.92, 0.07, "#9A7BFF", { move: "ear" }), ...both(0.21, -0.28, 0.25, CREAM, { w: 6 })]), eye: [0.44, 0.04, 0.2], snout: [0.09, 0.13, 0.4], snoutColour: "#FFB52E" },
  bluebird: { coat: "#3FA9FF", belly: "#FF8F4A", feet: "#FFB52E", arm: "#1F7FEA", parts: [...head([{ x: 0, y: -0.88, r: 0.1, c: "#3FA9FF" }]), { x: -0.5, y: 0.56, r: 0.13, c: "#1F7FEA", move: "tail" }], snout: [0.12, 0.12, 0.36], snoutColour: "#FFB52E" },
  puppy: { coat: "#F9C97C", belly: CREAM, feet: CREAM, parts: [...head([...both(0.54, -0.3, 0.17, "#B5672F", { move: "ear" }), ...both(0.57, -0.02, 0.14, "#B5672F", { move: "ear" }), ...both(0.55, 0.14, 0.11, "#B5672F", { move: "ear" }), { x: 0, y: -0.08, r: 0.2, c: CREAM, w: 6 }, { x: 0.21, y: -0.33, r: 0.17, c: "#B5672F", w: 4 }]), { x: 0.46, y: 0.6, r: 0.1, c: "#F9C97C", move: "tail" }], snout: [0.11, 0.075, 0.3], snoutColour: NOSE },
  kitten: { coat: "#FF9F45", belly: CREAM, feet: CREAM, parts: [...head([...ear(0.32, -0.7, 0.45, -0.98, 0.17, "#FF9F45"), { x: 0, y: -0.08, r: 0.15, c: CREAM, w: 5 }]), ...tail([[0.4, 0.68, 0.1], [0.55, 0.56, 0.09], [0.63, 0.4, 0.09]], "#FF9F45")], snout: [0.065, 0.048, 0.3], snoutColour: PINK },
  bunny: { coat: "#FFD3E0", belly: WHITE, feet: WHITE, parts: [...head([...both(0.19, -0.78, 0.13, "#FFD3E0", { move: "ear" }), ...both(0.215, -0.95, 0.125, "#FFD3E0", { move: "ear" }), ...both(0.24, -1.1, 0.11, "#FFD3E0", { move: "ear" }), { x: 0, y: -0.08, r: 0.15, c: WHITE, w: 5 }]), { x: 0.4, y: 0.68, r: 0.12, c: WHITE, move: "tail" }], snout: [0.065, 0.048, 0.3], snoutColour: "#FF8FB1" },
  hamster: { coat: "#FFB45C", belly: WHITE, feet: "#FFB3BF", arm: "#FFB3BF", wide: 0.42, parts: [{ x: 0, y: 0.38, r: 0.26, c: WHITE, w: 6 }, ...head([...both(0.37, -0.72, 0.13, "#FFB45C", { move: "ear" }), ...both(0.17, -0.1, 0.2, WHITE, { w: 5 })])], snout: [0.06, 0.045, 0.3], snoutColour: PINK },
  fox: { coat: "#FF7A2E", belly: CREAM, feet: "#6B2E1F", parts: [...head([...ear(0.32, -0.7, 0.42, -0.9, 0.17, "#FF7A2E"), ...both(0.46, -0.99, 0.06, "#6B2E1F", { w: 4, move: "ear" }), ...both(0.25, -0.08, 0.19, CREAM, { w: 5 })]), ...tail([[0.42, 0.66, 0.12], [0.55, 0.52, 0.17]], "#FF7A2E"), { x: 0.66, y: 0.32, r: 0.13, c: CREAM, w: 4, move: "tail" }], snout: [0.09, 0.065, 0.3], snoutColour: NOSE },
};

function build(o: Spec): WispPet {
  const wide = o.wide ?? 0.36;
  return alive([
    { x: 0, y: HEAD_Y, r: 0.46, c: o.coat, move: "head" },
    { x: 0, y: 0.42, r: wide, c: o.coat },
    ...both(0.21, 0.8, 0.12, o.feet, { w: 3 }),
    { x: 0, y: 0.5, r: 0.2, c: o.belly, w: 5 },
    ...both(wide + 0.07, 0.34, 0.13, o.arm ?? o.coat),
    ...o.parts,
  ], { eye: o.eye ?? [0.42, 0.04, 0.16], snout: [o.snout[0] / 0.46, o.snout[1] / 0.46, o.snout[2]], snoutColour: o.snoutColour });
}

/** A creature fitted from its picture: its own outline and colours, and its eyes where it has them. */
export function fittedPet(f: Fit): WispPet {
  return alive(f.balls, { eye: f.eye ?? [0.4, 0, 0.15], snout: [0, 0, 0], snoutColour: NOSE, blush: 0, bare: !f.eye, crisp: CRISP });
}

/** Balls given life: the first is the head, it breathes and hops, and what is marked moves. */
function alive(given: Ball[], face: Omit<Look, "paint">): WispPet {
  const balls = [...given];
  const top = balls[0]!;
  // Any ball not needed hides in the head, so it is there to pour out when the work begins.
  while (balls.length < BALLS) balls.push({ x: top.x, y: top.y, r: Math.min(0.12, top.r * 0.4), c: top.c, move: "head" });
  if (balls.length > BALLS) throw new Error("a creature has too many balls");
  const paint = new Float32Array(BALLS * 4);
  // A patch of colour holds firmly against the coat around it, so a belly or a mask stays clean.
  balls.forEach((b, i) => paint.set([...rgb(b.c), b.over ? -LAID : b.w ? b.w * 2 : 1], i * 4));
  const body = (t: number, out: Float32Array) => {
    const u = (t % 5.6) / 0.6;
    const hop = u < 1 ? Math.sin(Math.PI * u) * 0.2 : 0;
    const tilt = Math.sin(t * 0.65) * 0.035;
    const breath = Math.sin(t * 2.3);
    balls.forEach((b, i) => {
      let x = b.x, y = b.y - hop, r = b.r;
      if (b.move === "head" || b.move === "ear") { x += tilt; y -= breath * 0.012; }
      if (b.move === "ear") y -= Math.max(0, Math.sin(t * 1.1 + b.x * 3)) ** 8 * 0.06;
      if (b.move === "tail") x += Math.sin(t * 7) * 0.05 * Math.sign(b.x || 1);
      if (i === 1) r *= 1 + breath * 0.03;
      out[i * 3] = x; out[i * 3 + 1] = y; out[i * 3 + 2] = r;
    });
  };
  return { shape: { scale: 24, r: 6, strokes: () => [], body }, look: { paint, ...face } };
}

/** A creature that is not one of the ten: a round body in its own colours, with a lighter belly. */
function plain(coat: string, accent: string): Spec {
  const light = mix(coat, "#FFFFFF", 0.6);
  return { coat, belly: light, feet: accent, arm: coat, parts: [], snout: [0.07, 0.05, 0.3], snoutColour: accent };
}
function mix(a: string, b: string, k: number): string {
  const p = (h: string, i: number) => parseInt(h.slice(1 + i * 2, 3 + i * 2), 16);
  return `#${[0, 1, 2].map((i) => Math.round(p(a, i) * (1 - k) + p(b, i) * k).toString(16).padStart(2, "0")).join("")}`;
}
const HEX = /^#[0-9a-f]{6}$/i;
function specOf(ref: string): Spec {
  const r = resolveCreature(ref);
  if (r.from === "ten") return SPECS[r.ref as Species];
  if (r.doc) {
    const colours = r.doc.body.map((b) => b.colour).filter((c) => HEX.test(c));
    return plain(colours[0] ?? "#FFC94D", colours.find((c) => c !== colours[0]) ?? NOSE);
  }
  const m = packs()[0]!.creatures.find((c) => c.ref === r.ref);
  return plain(m?.colour && HEX.test(m.colour) ? m.colour : "#FFC94D", NOSE);
}

const made = new Map<string, WispPet>();
export function wispPet(ref: string): WispPet {
  let pet = made.get(ref);
  if (!pet) made.set(ref, (pet = build(specOf(ref))));
  return pet;
}
