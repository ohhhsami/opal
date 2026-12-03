// Which trail a creature leaves (plan/22-room-life.md, Traces), and in which colours. A document says its own
// (`trail`), as every figure does. The ten and the Monsters are written in code, so theirs are here. One that
// says none takes one that follows from how it is drawn and from its name, so it is always the same.
import { clampTrail } from "@egg/schema/creature";
import type { CreatureDoc, CreatureTrail } from "@egg/schema/creature";
import { rnd } from "../sparks.ts";
import { hsl, vivid } from "../sparkTints.ts";
import { formOf } from "../pets/packs.ts";
import type { Resolved } from "../pets/packs.ts";
import { HEIGHT } from "../pets/rig.ts";
import { ROOM_SIZE } from "../sparkHands.ts";
import { trace } from "./bits.ts";
import type { Trace } from "./bits.ts";

type Written = Partial<CreatureTrail> & { shape: CreatureTrail["shape"] };
const made = (t: Written): CreatureTrail => clampTrail(t, () => undefined)!;

/** The ten, then the Monsters, each by what it is. */
const WRITTEN: Record<string, Written> = {
  // Down that drifts to the floor.
  chick: { shape: "petal", way: "fall", size: 0.8, spread: 0.7 },
  // Paw prints, left and right.
  puppy: { shape: "dot", way: "weave", floor: true, size: 0.9, rate: 0.8, life: 1.6 },
  // A thread of wool it has pulled loose.
  kitten: { shape: "streak", size: 0.8, life: 1.5, spread: 1.6 },
  // Rings on water.
  duckling: { shape: "dot", fill: "line", way: "swell", floor: true, size: 1.5, rate: 0.6, life: 1.3 },
  // Dust kicked up at each hop.
  bunny: { shape: "dot", fill: "soft", way: "scatter", floor: true, size: 1.4, rate: 0.7, spread: 0.6 },
  // The line its belly leaves on ice.
  penguin: { shape: "track", size: 1.2, life: 1.2, spread: 0, colours: ["#5CC8FF"] },
  // Its brush, as a flame.
  fox: { shape: "streak", size: 2, life: 0.8, spread: 0.8, colours: ["#FF8B1F", "#FFD338"] },
  // Feathers turning over.
  owl: { shape: "petal", way: "tumble", size: 1.2, rate: 0.6, life: 1.5 },
  // Seeds from its cheeks.
  hamster: { shape: "dot", way: "scatter", floor: true, size: 0.5, rate: 1.6, spread: 0.7 },
  // Notes of its song, climbing.
  bluebird: { shape: "arc", way: "rise", size: 0.9, rate: 0.8, life: 1.3 },

  furlo: { shape: "petal", way: "tumble", size: 1.1, life: 1.4, colours: ["#3FCF7F", "#B6F03C"] },
  embry: { shape: "diamond", way: "rise", size: 0.6, rate: 1.5, life: 1.1, colours: ["#FF8B1F", "#FF4D5E", "#FFD338"] },
  tidbit: { shape: "dot", fill: "line", way: "rise", size: 0.9, rate: 0.9, life: 1.4, colours: ["#14B8B0", "#5CC8FF"] },
  zizzo: { shape: "zigzag", way: "flicker", size: 1.3, rate: 0.8, life: 0.6, colours: ["#FFD338", "#FF8B1F"] },
  pebbo: { shape: "square", way: "fall", size: 0.7, rate: 0.8, spread: 0.6 },
  rimo: { shape: "plus", way: "fall", size: 0.7, rate: 1.2, life: 1.6, spread: 0.5, colours: ["#5CC8FF", "#8FD3FF"] },
  twirlo: { shape: "arc", way: "weave", size: 1.2, rate: 1.2, life: 0.8, spread: 1.4 },
  moonlet: { shape: "arc", fill: "solid", way: "rise", size: 1.3, rate: 0.5, life: 1.8, spread: 0.4 },
  posy: { shape: "petal", way: "scatter", size: 0.9, rate: 0.9, life: 1.3 },
  tumtum: { shape: "dot", fill: "line", way: "swell", size: 1.6, rate: 0.5, life: 1.1 },
  bobbin: { shape: "streak", size: 0.5, life: 2.2, spread: 0.5 },
  hush: { shape: "dot", fill: "soft", way: "stay", size: 0.8, rate: 0.8, life: 2, spread: 1.6 },
  drakel: { shape: "drop", way: "rise", size: 1.1, rate: 0.9, life: 0.8, colours: ["#FF8B1F", "#FF4D5E"] },
  jabroo: { shape: "chevron", way: "scatter", size: 0.9, rate: 0.7, life: 0.7 },
  orbie: { shape: "arc", fill: "line", way: "orbit", size: 1.2, rate: 0.5, life: 1.5 },
  yolky: { shape: "triangle", way: "fall", size: 0.7, rate: 0.6, spread: 0.6 },
  rivet: { shape: "square", fill: "line", way: "stay", floor: true, size: 1.5, rate: 0.6, life: 1.6 },
  snuffo: { shape: "dot", way: "scatter", floor: true, size: 0.45, rate: 2.2, life: 0.8, spread: 0.8 },
  mellow: { shape: "petal", way: "stay", floor: true, size: 1, rate: 0.5, life: 2.4, colours: ["#3FCF7F", "#B6F03C"] },
  koilo: { shape: "track", size: 1.3, life: 1.4, spread: 1.6, colours: ["#5CC8FF", "#3D8BFF"] },
};

/** The trails of those written in code, by reference. */
export const OWN_TRAILS: Record<string, CreatureTrail> = Object.fromEntries(Object.entries(WRITTEN).map(([ref, t]) => [ref, made(t)]));

/** What one that says nothing may be given, by how it is drawn. */
const SPARE: Written[] = [
  { shape: "dot", way: "stay" },
  { shape: "dash", way: "stay" },
  { shape: "square", way: "step" },
  { shape: "dot", fill: "line", way: "swell" },
  { shape: "plus", way: "rise" },
  { shape: "triangle", way: "tumble" },
  { shape: "diamond", way: "scatter" },
  { shape: "streak" },
  { shape: "flag" },
  { shape: "arc", way: "weave" },
];

const number = (text: string): number => [...text].reduce((a, c) => (Math.imul(a, 31) + c.charCodeAt(0)) | 0, 7);

/** The trail a document with none of its own takes: its look decides where it can, and its name the rest. */
function spare(doc: CreatureDoc | undefined, ref: string): CreatureTrail {
  const look = (doc?.look ?? {}) as { flats?: { shape?: string }[]; swarms?: unknown[]; blobs?: unknown[]; hair?: unknown[] };
  const flats = look.flats ?? [];
  const key = number(doc ? `${doc.name}|${doc.id}` : ref);
  const size = 0.8 + 0.5 * rnd(key, 1, 1);
  if (flats.some((f) => f.shape === "voxels" || f.shape === "pixels")) return made({ shape: "square", way: rnd(key, 2, 1) < 0.5 ? "step" : "stay", size });
  if (look.swarms?.length) return made({ shape: "dot", way: "orbit", size: size * 0.8 });
  if (look.blobs?.length) return made({ shape: "dot", fill: "soft", way: "swell", size });
  if (look.hair?.length) return made({ shape: "streak", size, spread: 1.4 });
  return made({ ...SPARE[Math.floor(rnd(key, 3, 1) * SPARE.length)]!, size });
}

const kept = new WeakMap<CreatureDoc, CreatureTrail>();

/** The trail of a creature, whatever it is. */
export function trailOf(who: Resolved): CreatureTrail {
  const doc = who.doc;
  if (doc?.trail) return doc.trail;
  if (!doc) return OWN_TRAILS[who.ref] ?? spare(undefined, who.ref);
  let t = kept.get(doc);
  if (!t) kept.set(doc, (t = spare(doc, who.ref)));
  return t;
}

const HEX = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i;
/** Every colour written in something, in the order written. */
function written(v: unknown, out: string[]): string[] {
  if (typeof v === "string") { if (HEX.test(v)) out.push(v); }
  else if (Array.isArray(v)) for (const x of v) written(x, out);
  else if (v && typeof v === "object") for (const x of Object.values(v)) written(x, out);
  return out;
}

/**
 * The hues a body is, the most its own first: full colours, those written most often and earliest counting
 * most, and no two alike. White, ink and skin say nothing here.
 */
export function huesOf(colours: readonly string[]): number[] {
  const score = new Map<number, { hue: number; score: number }>();
  colours.forEach((c, i) => {
    const v = hsl(c);
    if (!v || v[1] < 0.3 || v[2] < 0.16 || v[2] > 0.9) return;
    const k = Math.round(v[0] * 24) % 24;
    const s = (v[1] * (1 - Math.abs(v[2] - 0.55))) / (1 + i * 0.05);
    const had = score.get(k);
    if (had) had.score += s;
    else score.set(k, { hue: v[0], score: s });
  });
  const out: number[] = [];
  for (const { hue } of [...score.values()].sort((a, b) => b.score - a.score)) {
    if (out.every((h) => Math.min(Math.abs(h - hue), 1 - Math.abs(h - hue)) > 0.07)) out.push(hue);
    if (out.length === 3) break;
  }
  return out;
}

/**
 * A trail's three colours, as the renderer takes them, and how many of them are its own. Those the trail says,
 * else the body's; then the egg's accent and the accent's opposite fill what is left. Always full colour: deep
 * enough to read on the white room, light enough for the night, never grey.
 */
export function trailTints(trail: CreatureTrail, body: readonly string[], doc: CreatureDoc | undefined, accent: string, dark: boolean): { tints: number[]; colours: number } {
  const said = trail.colours?.map((c) => hsl(c)).filter((v): v is [number, number, number] => !!v && v[1] >= 0.2).map((v) => v[0]) ?? [];
  // The line round a figure is everyone's, so it says nothing of whose trail this is.
  const { line: _, ...look } = (doc?.look ?? {}) as Record<string, unknown>;
  const own = said.length ? said : huesOf(doc ? written([doc.body, doc.head, doc.tail, look, doc.paints], []) : body);
  const a = hsl(accent);
  const spare = a && a[1] >= 0.2 ? a[0] : 0.62;
  const hues = [...own];
  if (!hues.length) hues.push(spare);
  const colours = hues.length;
  while (hues.length < 3) hues.push(hues.length === 1 ? spare : spare + 0.45);
  const tints = new Array<number>(9).fill(0);
  hues.slice(0, 3).forEach((h, i) => vivid(h, dark, tints, i * 3));
  return { tints, colours };
}

/**
 * One creature's way, begun: its trail, how tall it stands in the room at its stage, its colours. How high it
 * hangs or flies is in the height it is followed at, so it is not counted here.
 */
export function traceOf(who: Resolved, stage: number, seed: number, accent: string, dark: boolean): Trace {
  const form = formOf(who, stage);
  const trail = trailOf(who);
  const { tints, colours } = trailTints(trail, form.parts.map((p) => p.color), who.doc, accent, dark);
  return trace(trail, seed, (form.sizes?.[stage - 1] ?? HEIGHT[stage]!) * ROOM_SIZE, 0, tints, colours);
}
