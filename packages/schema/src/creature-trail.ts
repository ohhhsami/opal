// What a creature leaves behind it as it moves about (plan/22-room-life.md, Traces): small bits of one shape
// that go their own way and fade, or a ribbon. Part of the creature document (creature.ts), with its own clamp.
// No imports, as the document has none but its own.

/**
 * What a bit is. `flag` (a banner of stripes in its colours, stood up behind it), `streak` (a thin ribbon that
 * narrows to nothing) and `track` (a line laid on the floor) are ribbons; the rest are bits.
 */
export const TRAIL_SHAPES = ["dot", "square", "triangle", "diamond", "plus", "dash", "chevron", "arc", "zigzag", "drop", "petal", "flag", "streak", "track"] as const;
export type TrailShape = (typeof TRAIL_SHAPES)[number];
export const TRAIL_RIBBONS: readonly TrailShape[] = ["flag", "streak", "track"];

/** How a bit is drawn: filled, as its outline, or as a soft blur with no edge. */
export const TRAIL_FILLS = ["solid", "line", "soft"] as const;
export type TrailFill = (typeof TRAIL_FILLS)[number];

/**
 * What a bit does once it is left. `stay` holds where it was laid and shrinks. `rise` floats up. `fall` drops to
 * the floor and lies there. `scatter` is flung out to the sides. `orbit` circles the way it came. `step` keeps to
 * a grid and climbs a square at a time, as a thing on a screen. `swell` grows as it goes. `tumble` turns over and
 * over as it sinks. `flicker` jumps about and blinks. `weave` is laid to one side and then the other. A ribbon
 * takes only how far it waves, from `spread`.
 */
export const TRAIL_WAYS = ["stay", "rise", "fall", "scatter", "orbit", "step", "swell", "tumble", "flicker", "weave"] as const;
export type TrailWay = (typeof TRAIL_WAYS)[number];

/**
 * A creature's trace. `floor` lays it on the floor under the creature, where the others come off the middle of
 * its body: prints, ripples, a line; one in the air leaves it in the air all the same. `size`, `rate` (how
 * many), `life` (how long each lasts) and `spread` (how far from its way they go) are each 1 when left alone.
 * `colours` are up to three; left out, they are the body's own.
 */
export type CreatureTrail = { shape: TrailShape; fill: TrailFill; way: TrailWay; floor: boolean; size: number; rate: number; life: number; spread: number; colours?: string[] };

export const TRAIL_RANGE = { size: [0.4, 2.5], rate: [0.3, 3], life: [0.4, 3], spread: [0, 2.5] } as const;
const NUMBERS = ["size", "rate", "life", "spread"] as const;
const HEX = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i;
const r3 = (v: number): number => Math.round(v * 1000) / 1000;

/** A trace as written, brought into range, each change said. Null when none was written, or it was not one. */
export function clampTrail(raw: unknown, say: (what: string) => void): CreatureTrail | null {
  if (raw === undefined || raw === null) return null;
  if (typeof raw !== "object" || Array.isArray(raw)) return (say("trail: not a trace, so it takes the one that comes with its body"), null);
  const r = raw as Record<string, unknown>;
  const pick = <T extends string>(v: unknown, among: readonly T[], name: string, fallback: T): T => {
    if (v === undefined || v === null) return fallback;
    const s = typeof v === "string" ? v.toLowerCase() : "";
    if ((among as readonly string[]).includes(s)) return s as T;
    say(`trail.${name}: ${JSON.stringify(v)} is not one of ${among.join(", ")}, used ${fallback}`);
    return fallback;
  };
  const shape = pick(r.shape, TRAIL_SHAPES, "shape", "dot");
  const out: CreatureTrail = { shape, fill: pick(r.fill, TRAIL_FILLS, "fill", "solid"), way: pick(r.way, TRAIL_WAYS, "way", "stay"), floor: r.floor === true || (r.floor === undefined && shape === "track"), size: 1, rate: 1, life: 1, spread: 1 };
  for (const name of NUMBERS) {
    const v = r[name];
    if (v === undefined || v === null) continue;
    const [lo, hi] = TRAIL_RANGE[name];
    const n = typeof v === "number" && Number.isFinite(v) ? v : null;
    if (n === null) { say(`trail.${name}: not a number, used 1`); continue; }
    out[name] = r3(Math.min(hi, Math.max(lo, n)));
    if (out[name] !== r3(n)) say(`trail.${name}: ${n} brought to ${out[name]} (it goes from ${lo} to ${hi})`);
  }
  const written = r.colours ?? r.colors;
  if (written !== undefined && written !== null) {
    const list = Array.isArray(written) ? written.filter((c): c is string => typeof c === "string" && HEX.test(c.trim())).map((c) => c.trim()) : [];
    if (!Array.isArray(written) || list.length !== written.length) say("trail.colours: only colours written as #rrggbb are kept");
    if (list.length > 3) say("trail.colours: it takes three at most");
    if (list.length) out.colours = list.slice(0, 3);
  }
  return out;
}
