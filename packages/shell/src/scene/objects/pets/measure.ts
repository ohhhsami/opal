// Looking at a shape as numbers (plan/37-creatures.md): what a hatchling is told about a creature or a 3D model
// it is given to go by. Its outline as a grid, its colours by share, how wide it is at each height, and a rough
// of it written as a creature document. Plain numbers, so it runs and tests without a page.
import { clampCreature, shapeBox } from "@egg/schema/creature";
import type { CreatureDoc, CreatureSolid } from "@egg/schema/creature";

/** A colour and how much of the whole is that colour, 0 to 1. */
export type Share = { colour: string; share: number };
/** How wide and deep something is at one height, each as a share of how tall it is. */
export type Band = { y: number; wide: number; deep: number; front: number; colour: string };

const hex = (r: number, g: number, b: number): string => `#${[r, g, b].map((c) => Math.round(Math.min(255, Math.max(0, c))).toString(16).padStart(2, "0")).join("")}`.toUpperCase();
/** Linear light, as a vertex colour holds it, to the 0 to 255 a written colour is in. */
export const toByte = (v: number): number => (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055) * 255;

/**
 * The outline of a picture as rows of text, top first: `#` where it is, `.` where it is not. `alpha` is the
 * picture's coverage, one number in 0 to 255 for each pixel, row by row.
 */
export function silhouette(alpha: ArrayLike<number>, width: number, height: number, cols = 12, rows = 12): string[] {
  const out: string[] = [];
  for (let r = 0; r < rows; r++) {
    let line = "";
    for (let c = 0; c < cols; c++) {
      let filled = 0;
      let all = 0;
      const [x0, x1] = [Math.floor((c * width) / cols), Math.floor(((c + 1) * width) / cols)];
      const [y0, y1] = [Math.floor((r * height) / rows), Math.floor(((r + 1) * height) / rows)];
      for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
        all++;
        if (alpha[y * width + x]! > 100) filled++;
      }
      line += all && filled / all > 0.35 ? "#" : ".";
    }
    out.push(line);
  }
  return out;
}

/** The few colours that make up a set of samples (r, g, b in 0 to 255, three numbers each), most of it first. */
export function palette(rgb: ArrayLike<number>, most = 6): Share[] {
  // Gathered by rounding each colour to a coarse step, then each gathering is said by its own average.
  const bins = new Map<number, [number, number, number, number]>();
  const n = Math.floor(rgb.length / 3);
  for (let i = 0; i < n; i++) {
    const [r, g, b] = [rgb[i * 3]!, rgb[i * 3 + 1]!, rgb[i * 3 + 2]!];
    const key = (Math.round(r / 36) << 8) | (Math.round(g / 36) << 4) | Math.round(b / 36);
    const bin = bins.get(key) ?? [0, 0, 0, 0];
    bin[0] += r;
    bin[1] += g;
    bin[2] += b;
    bin[3]++;
    bins.set(key, bin);
  }
  return [...bins.values()].sort((a, b) => b[3] - a[3]).slice(0, most).map((b) => ({ colour: hex(b[0] / b[3], b[1] / b[3], b[2] / b[3]), share: Math.round((b[3] / Math.max(1, n)) * 100) / 100 })).filter((s) => s.share >= 0.02);
}

/**
 * How wide and deep a cloud of points is at each height. The points are taken as already one unit tall, on the
 * floor, facing +z; `rgb` gives each its colour in 0 to 255 when it has one.
 */
export function bands(points: ArrayLike<number>, rgb?: ArrayLike<number>, count = 7): Band[] {
  const n = Math.floor(points.length / 3);
  const out: Band[] = [];
  for (let k = 0; k < count; k++) {
    const [lo, hi] = [k / count, (k + 1) / count];
    const xs: number[] = [];
    const zs: number[] = [];
    const own: number[] = [];
    for (let i = 0; i < n; i++) {
      const y = points[i * 3 + 1]!;
      if (y < lo || y > hi) continue;
      xs.push(Math.abs(points[i * 3]!));
      zs.push(points[i * 3 + 2]!);
      if (rgb) own.push(rgb[i * 3]!, rgb[i * 3 + 1]!, rgb[i * 3 + 2]!);
    }
    if (xs.length < 4) continue;
    xs.sort((a, b) => a - b);
    zs.sort((a, b) => a - b);
    // Out from the middle as far as the shape goes on without a break: an arm or a hand held clear of the
    // trunk is not the trunk. Then the outermost few points are left out, so one spike does not make a band wide.
    let reach = xs.length;
    for (let i = 1; i < xs.length; i++) if (xs[i]! - xs[i - 1]! > 0.07 && i > xs.length * 0.3) {
      reach = i;
      break;
    }
    const at = (list: number[], q: number, n = list.length): number => list[Math.min(n - 1, Math.floor(n * q))]!;
    const [back, fore] = [at(zs, 0.03), at(zs, 0.97)];
    out.push({ y: (lo + hi) / 2, wide: at(xs, 0.95, reach) * 2, deep: fore - back, front: (fore + back) / 2, colour: palette(own, 1)[0]?.colour ?? "#FFC94D" });
  }
  return out;
}

/**
 * A rough of a shape as a creature document: one ball for each height, as wide and deep as the shape is there,
 * in the colour it mostly is there. It has no limbs, no face and no way of moving: it is somewhere to start from.
 */
export function roughCreature(name: string, of: Band[]): CreatureDoc {
  const tall = of.length ? 1 / of.length : 1;
  const body = of.filter((b) => b.wide > 0.03 && b.deep > 0.03).map((b, i) => ({ name: `height ${Math.round(b.y * 100)}%`, kind: "ball", at: [0, b.y, b.front], r: [b.wide / 2, tall * 0.95, b.deep / 2], colour: b.colour, melt: i ? 0.12 : 0.05 }));
  return clampCreature({ name: name.slice(0, 40), after: { name }, body }).doc;
}

/** The same measures of a creature document, from its solids: for one whose outline has not been drawn. */
export function bandsOf(doc: CreatureDoc, count = 7): Band[] {
  const all: CreatureSolid[] = [...doc.body, ...(doc.head?.parts ?? []), ...(doc.arms?.parts ?? []), ...(doc.feet?.parts ?? [])];
  const out: Band[] = [];
  for (let k = 0; k < count; k++) {
    const y = (k + 0.5) / count;
    let wide = 0;
    let back = Infinity;
    let fore = -Infinity;
    let colour = "";
    let most = 0;
    for (const s of all) {
      const [lo, hi] = shapeBox(s, true);
      if (y < lo[1] || y > hi[1]) continue;
      wide = Math.max(wide, hi[0] - lo[0]);
      back = Math.min(back, lo[2]);
      fore = Math.max(fore, hi[2]);
      const size = (hi[0] - lo[0]) * (hi[2] - lo[2]);
      if (size > most) [most, colour] = [size, s.colour];
    }
    if (wide > 0) out.push({ y, wide, deep: fore - back, front: (fore + back) / 2, colour });
  }
  return out;
}

const pc = (v: number): string => `${Math.round(v * 100)}%`;
const r2 = (v: number): number => Math.round(v * 100) / 100;

/** A creature document said in a few lines: what a reader wants before the numbers. */
export function describeCreature(doc: CreatureDoc): string {
  const lines: string[] = [];
  const said = (list: CreatureSolid[]): string => list.map((s) => `${s.name ? `"${s.name}" ` : ""}${s.kind} ${s.colour}${s.mirror ? " on both sides" : ""}`).join(", ");
  lines.push(`${doc.name || "A creature"}${doc.after ? `, made after ${doc.after.name}${doc.after.by ? ` by ${doc.after.by}` : ""}` : ""}. Moves by ${doc.move.gait}${doc.move.hover ? `, hanging ${doc.move.hover} over the floor` : ""}.`);
  lines.push(`Body: ${said(doc.body)}.`);
  if (doc.head) lines.push(`Head on a neck at y ${doc.head.pivot[1]}: ${said(doc.head.parts)}.`);
  lines.push(doc.eyes ? `Eyes: ${doc.eyes.x === 0 ? "one, in the middle" : `two, ${r2(doc.eyes.x * 2)} apart`}, at y ${doc.eyes.y}, ${doc.eyes.r} across.${doc.mouth ? ` Mouth at y ${doc.mouth.y}.` : " No mouth."}` : "No eyes of its own.");
  for (const [what, l] of [["Arms", doc.arms], ["Feet", doc.feet]] as const) lines.push(l ? `${what}${l.float ? " (hanging in the air)" : ""}: ${said(l.parts)}.` : `No ${what.toLowerCase()}.`);
  if (doc.tail) lines.push(`Tail: ${said(doc.tail.parts)}.`);
  if (doc.wings) lines.push(`Wings${doc.wings.colour ? ` ${doc.wings.colour}` : " of pearl"}.`);
  lines.push(`Wide by height: ${bandsOf(doc).map((b) => `${pc(b.y)} up ${r2(b.wide)}`).join(", ")}.`);
  return lines.join("\n");
}

/** What a 3D model that is not a creature is, said in a few lines, from its measures. */
export function describeModel(name: string, size: readonly [number, number, number], colours: Share[], of: Band[], front: string[], side: string[]): string {
  return [
    `"${name}" is a 3D model, not a creature document. Brought to one unit tall it is ${r2(size[0])} wide and ${r2(size[2])} deep.`,
    `Colours: ${colours.map((c) => `${c.colour} ${pc(c.share)}`).join(", ") || "none read"}.`,
    `Wide and deep by height: ${of.map((b) => `${pc(b.y)} up ${r2(b.wide)} by ${r2(b.deep)} ${b.colour}`).join("; ")}.`,
    `From the front (left to right, top first, each cell ${Math.round((1.5 / (front[0]?.length ?? 12)) * 1000) / 1000} of its height):`,
    ...front,
    "From its left side (front to the right):",
    ...side,
    "A rough of it is given as a document: one ball for each height. It has no limbs, no face and no way of moving. Write those, and its real solids.",
  ].join("\n");
}
