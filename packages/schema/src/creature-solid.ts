// The solids and paints a creature document is written in (plan/37-creatures.md), and bringing each one into
// something that sculpts. Plain numbers and no imports, so any page can take it.

/** x is the creature's right, y is up, z is its front. About one unit tall, standing on y = 0. */
export type Vec3 = [number, number, number];

/**
 * A solid's shape. `ball`: a ball, or an ellipsoid with three radii. `limb`: a rounded limb from `a` to `b` with a
 * radius at each end. `box`: a block with rounded edges. `cone`: flat-ended, from `a` to `b`, so a cylinder when
 * both radii are the same and a cone when one is small. `ring`: a ring lying flat round `at`. `tilt` turns a
 * shape about x, y and z, in radians.
 */
export type CreatureShape =
  | { kind: "ball"; at: Vec3; r: number | Vec3; tilt?: Vec3 }
  | { kind: "limb"; a: Vec3; b: Vec3; ra: number; rb: number }
  | { kind: "box"; at: Vec3; half: Vec3; round: number; tilt?: Vec3 }
  | { kind: "cone"; a: Vec3; b: Vec3; ra: number; rb: number; round: number }
  | { kind: "ring"; at: Vec3; r: number; thick: number; tilt?: Vec3 };
export const CREATURE_SHAPES = ["ball", "limb", "box", "cone", "ring"] as const;

/**
 * A solid: its shape, its colour, how far it melts into the solids before it, and whether it is on both sides.
 * `name` says what it is ("ear", "screen"), for whoever reads or changes the document.
 */
export type CreatureSolid = CreatureShape & { name?: string; colour: string; melt: number; mirror: boolean };
/** Colour laid on the surface inside a shape, without changing the form. `soft` is the width of its edge. */
export type CreaturePaint = CreatureShape & { colour: string; soft: number; mirror: boolean };

/** The box a creature is sculpted in. */
export const CREATURE_BOX = { x: 0.72, y: 1.45, front: 0.7, back: -0.72 } as const;
/** Nothing thinner than this survives the sculpting grid. */
export const THIN = 0.014;

export type Say = (what: string) => void;
/** A melt nobody wrote: it becomes the usual one, or less for a solid too thin to take it. */
export const UNSET = -1;
type Raw = Record<string, unknown>;

const isObj = (v: unknown): v is Raw => !!v && typeof v === "object" && !Array.isArray(v);
export const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : typeof v === "string" && v.trim() !== "" && Number.isFinite(Number(v)) ? Number(v) : null);
export const within = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));
const round4 = (v: number): number => Math.round(v * 10000) / 10000;

/** Three numbers, from a list or from { x, y, z }. */
export function vec(v: unknown): Vec3 | null {
  const list = Array.isArray(v) ? v : isObj(v) ? [v.x, v.y, v.z] : null;
  if (!list || list.length < 3) return null;
  const out = list.slice(0, 3).map(num);
  return out.every((n) => n !== null) ? (out as Vec3) : null;
}

const NAMED: Record<string, string> = { white: "#FFFFFF", black: "#221E3D", red: "#FF4D5E", orange: "#FF8B1F", yellow: "#FFD338", green: "#3FCF7F", blue: "#3D6BFF", purple: "#8B5CF6", pink: "#FF8FA8", cream: "#FFF5E4", brown: "#B5672F", teal: "#14B8B0" };

/**
 * A colour as #RRGGBB. Egg has no grey: a colour with no hue in it, between white and ink, takes a little
 * violet at the same lightness.
 */
export function colour(v: unknown, fallback: string, at: string, say: Say): string {
  let hex: string | null = null;
  if (typeof v === "string") {
    const s = v.trim();
    const short = /^#?([0-9a-f])([0-9a-f])([0-9a-f])$/i.exec(s);
    const long = /^#?([0-9a-f]{6})(?:[0-9a-f]{2})?$/i.exec(s);
    if (long) hex = `#${long[1]!.toUpperCase()}`;
    else if (short) hex = `#${short[1]}${short[1]}${short[2]}${short[2]}${short[3]}${short[3]}`.toUpperCase();
    else if (NAMED[s.toLowerCase()]) hex = NAMED[s.toLowerCase()]!;
  }
  if (!hex) {
    say(`${at}: colour ${JSON.stringify(v ?? null)} is not #RRGGBB, used ${fallback}`);
    return fallback;
  }
  const n = Number.parseInt(hex.slice(1), 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  const hi = Math.max(r, g, b);
  const lo = Math.min(r, g, b);
  if (hi - lo < 22 && hi > 52 && hi < 232) {
    // Violet at the same lightness: red and green drawn down a little, blue lifted.
    const tinted = `#${[r * 0.9, g * 0.88, Math.min(255, b * 1.12 + 14)].map((c) => Math.round(c).toString(16).padStart(2, "0")).join("")}`.toUpperCase();
    say(`${at}: ${hex} is grey, which Opal does not use, so it became ${tinted}`);
    return tinted;
  }
  return hex;
}

const radius = (v: unknown, fallback: number): number => Math.abs(num(v) ?? fallback);

/** One shape, or null when it cannot be read. Numbers are taken as written here: `fit` brings them into range. */
function shape(r: Raw, at: string, say: Say): CreatureShape | null {
  const kind = typeof r.kind === "string" ? r.kind.toLowerCase() : "";
  const tilt = vec(r.tilt);
  const turned = tilt && tilt.some((t) => Math.abs(t) > 1e-4) ? { tilt } : {};
  const centre = vec(r.at) ?? vec(r.center) ?? vec(r.centre);
  const ends = (): [Vec3, Vec3] | null => {
    const a = vec(r.a) ?? vec(r.from);
    const b = vec(r.b) ?? vec(r.to);
    return a && b ? [a, b] : null;
  };
  if (kind === "ball" || kind === "sphere" || kind === "ellipsoid") {
    if (!centre) return (say(`${at}: a ball needs "at": [x, y, z], left out`), null);
    const three = vec(r.r);
    return { kind: "ball", at: centre, r: three ? (three.map(Math.abs) as Vec3) : radius(r.r, 0.1), ...turned };
  }
  if (kind === "limb" || kind === "capsule") {
    const e = ends();
    if (!e) return (say(`${at}: a limb needs "a" and "b", left out`), null);
    const one = radius(r.r, 0.05);
    return { kind: "limb", a: e[0], b: e[1], ra: radius(r.ra, one), rb: radius(r.rb, radius(r.ra, one)) };
  }
  if (kind === "box" || kind === "cube") {
    if (!centre) return (say(`${at}: a box needs "at": [x, y, z], left out`), null);
    const half = vec(r.half) ?? (vec(r.size)?.map((s) => s / 2) as Vec3 | undefined) ?? (num(r.half) !== null ? [num(r.half)!, num(r.half)!, num(r.half)!] : null);
    if (!half) return (say(`${at}: a box needs "half": [x, y, z], left out`), null);
    return { kind: "box", at: centre, half: half.map(Math.abs) as Vec3, round: radius(r.round, 0.04), ...turned };
  }
  if (kind === "cone" || kind === "cylinder") {
    const e = ends();
    if (!e) return (say(`${at}: a cone needs "a" and "b", left out`), null);
    const one = radius(r.r, 0.1);
    return { kind: "cone", a: e[0], b: e[1], ra: radius(r.ra, one), rb: radius(r.rb, kind === "cylinder" ? radius(r.ra, one) : 0), round: radius(r.round, 0.02) };
  }
  if (kind === "ring" || kind === "torus") {
    if (!centre) return (say(`${at}: a ring needs "at": [x, y, z], left out`), null);
    return { kind: "ring", at: centre, r: radius(r.r, 0.2), thick: radius(r.thick, 0.04), ...turned };
  }
  say(`${at}: kind ${JSON.stringify(r.kind ?? null)} is not one of ${CREATURE_SHAPES.join(", ")}, left out`);
  return null;
}

/** A list of solids as written. `fallback` is the colour for one that names none. */
export function solids(raw: unknown, at: string, most: number, fallback: string, say: Say): CreatureSolid[] {
  if (raw === undefined || raw === null) return [];
  if (!Array.isArray(raw)) return (say(`${at}: not a list, left out`), []);
  const out: CreatureSolid[] = [];
  raw.forEach((item, i) => {
    const here = `${at}[${i}]`;
    if (!isObj(item)) return say(`${here}: not a solid, left out`);
    const s = shape(item, here, say);
    if (!s) return;
    const c = item.colour ?? item.color;
    const name = typeof item.name === "string" && item.name.trim() ? { name: item.name.trim().slice(0, 24) } : {};
    out.push({ ...name, ...s, colour: c === undefined ? fallback : colour(c, fallback, here, say), melt: num(item.melt) === null ? UNSET : Math.abs(num(item.melt)!), mirror: item.mirror === true });
  });
  if (out.length > most) say(`${at}: ${out.length} solids, kept the first ${most}`);
  return out.slice(0, most);
}

export function paints(raw: unknown, at: string, most: number, say: Say): CreaturePaint[] {
  if (raw === undefined || raw === null) return [];
  if (!Array.isArray(raw)) return (say(`${at}: not a list, left out`), []);
  const out: CreaturePaint[] = [];
  raw.forEach((item, i) => {
    const here = `${at}[${i}]`;
    if (!isObj(item)) return say(`${here}: not a paint, left out`);
    const s = shape(item, here, say);
    if (!s) return;
    out.push({ ...s, colour: colour(item.colour ?? item.color, "#FFFFFF", here, say), soft: Math.abs(num(item.soft) ?? 0.02), mirror: item.mirror === true });
  });
  if (out.length > most) say(`${at}: ${out.length} paints, kept the first ${most}`);
  return out.slice(0, most);
}

/** The turn a tilt gives, as rows: about x, then y, then z. */
export function turn(tilt: Vec3): [Vec3, Vec3, Vec3] {
  const [cx, cy, cz] = tilt.map(Math.cos) as Vec3;
  const [sx, sy, sz] = tilt.map(Math.sin) as Vec3;
  return [[cz * cy, cz * sy * sx - sz * cx, cz * sy * cx + sz * sx], [sz * cy, sz * sy * sx + cz * cx, sz * sy * cx - cz * sx], [-sy, cy * sx, cy * cx]];
}

/** The box a shape fits in: [least, most]. A mirrored one reaches as far left as right. */
export function reach(s: CreatureShape, mirror = false): [Vec3, Vec3] {
  let lo: Vec3;
  let hi: Vec3;
  if (s.kind === "limb" || s.kind === "cone") {
    // A limb's ends are balls. A cone's are flat discs, which reach less far along the way the cone points.
    const long = Math.hypot(s.b[0] - s.a[0], s.b[1] - s.a[1], s.b[2] - s.a[2]) || 1;
    const flat = (i: number): number => (s.kind === "cone" ? Math.sqrt(Math.max(0, 1 - ((s.b[i]! - s.a[i]!) / long) ** 2)) : 1);
    lo = s.a.map((v, i) => Math.min(v - s.ra * flat(i), s.b[i]! - s.rb * flat(i))) as Vec3;
    hi = s.a.map((v, i) => Math.max(v + s.ra * flat(i), s.b[i]! + s.rb * flat(i))) as Vec3;
  } else {
    const m = turn(s.tilt ?? [0, 0, 0]);
    // How far it reaches along each axis once turned.
    const ext = m.map((row) => {
      if (s.kind === "ball") {
        const r = typeof s.r === "number" ? [s.r, s.r, s.r] : s.r;
        return Math.hypot(row[0] * r[0]!, row[1] * r[1]!, row[2] * r[2]!);
      }
      if (s.kind === "box") return Math.abs(row[0]) * s.half[0] + Math.abs(row[1]) * s.half[1] + Math.abs(row[2]) * s.half[2];
      return Math.hypot(row[0], row[2]) * s.r + s.thick;
    }) as Vec3;
    lo = s.at.map((v, i) => v - ext[i]!) as Vec3;
    hi = s.at.map((v, i) => v + ext[i]!) as Vec3;
  }
  if (mirror) {
    const far = Math.max(Math.abs(lo[0]), Math.abs(hi[0]));
    lo[0] = -far;
    hi[0] = far;
  }
  return [lo, hi];
}

/** Where a shape is: its middle. */
export const middle = (s: CreatureShape): Vec3 => (s.kind === "limb" || s.kind === "cone" ? (s.a.map((v, i) => (v + s.b[i]!) / 2) as Vec3) : s.at);

/** The same shape, grown by `k` and then moved by `d`. */
export function moved<T extends CreatureShape>(s: T, k: number, d: Vec3): T {
  const p = (v: Vec3): Vec3 => [round4(v[0] * k + d[0]), round4(v[1] * k + d[1]), round4(v[2] * k + d[2])];
  const g = (v: number): number => round4(v * k);
  const out = { ...s } as CreatureShape;
  if (out.kind === "limb" || out.kind === "cone") Object.assign(out, { a: p(out.a), b: p(out.b), ra: g(out.ra), rb: g(out.rb) });
  else out.at = p(out.at);
  if (out.kind === "ball") out.r = typeof out.r === "number" ? g(out.r) : (out.r.map(g) as Vec3);
  if (out.kind === "box") Object.assign(out, { half: out.half.map(g), round: g(out.round) });
  if (out.kind === "cone") out.round = g(out.round);
  if (out.kind === "ring") Object.assign(out, { r: g(out.r), thick: g(out.thick) });
  return out as T;
}

/** The same shape on the other side. */
export function flipped<T extends CreatureShape>(s: T): T {
  const f = (v: Vec3): Vec3 => [-v[0], v[1], v[2]];
  const out = { ...s } as CreatureShape;
  if (out.kind === "limb" || out.kind === "cone") Object.assign(out, { a: f(out.a), b: f(out.b) });
  else {
    out.at = f(out.at);
    if (out.tilt) out.tilt = [out.tilt[0], -out.tilt[1], -out.tilt[2]];
  }
  return out as T;
}

/**
 * Brings one shape's numbers into what sculpts: inside the box, nothing thinner than the grid, no limb without
 * length. Says what it changed.
 */
export function fit<T extends CreatureShape>(s: T, at: string, say: Say): T {
  const B = CREATURE_BOX;
  const changed: string[] = [];
  const c = (what: string, v: number, lo: number, hi: number): number => {
    const w = round4(within(v, lo, hi));
    if (Math.abs(w - v) > 1e-4) changed.push(`${what} ${round4(v)} to ${w}`);
    return w;
  };
  const p = (what: string, v: Vec3): Vec3 => [c(`${what} x`, v[0], -B.x, B.x), c(`${what} y`, v[1], -0.05, B.y), c(`${what} z`, v[2], B.back, B.front)];
  const out = { ...s } as CreatureShape;
  if (out.kind === "ball") {
    out.at = p("at", out.at);
    out.r = typeof out.r === "number" ? c("r", out.r, THIN, 0.7) : (out.r.map((v) => c("r", v, THIN, 0.7)) as Vec3);
  } else if (out.kind === "limb" || out.kind === "cone") {
    out.a = p("a", out.a);
    out.b = p("b", out.b);
    if (Math.hypot(out.a[0] - out.b[0], out.a[1] - out.b[1], out.a[2] - out.b[2]) < 0.01) {
      out.b = [out.b[0], round4(out.b[1] + 0.05), out.b[2]];
      changed.push("b moved off a, which it was on top of");
    }
    out.ra = c("ra", out.ra, out.kind === "cone" ? 0 : THIN, 0.5);
    out.rb = c("rb", out.rb, out.kind === "cone" ? 0 : THIN, 0.5);
    // A limb whose ends differ by more than its length is one ball inside the other, and has no surface between.
    const long = Math.hypot(out.a[0] - out.b[0], out.a[1] - out.b[1], out.a[2] - out.b[2]);
    if (out.kind === "limb" && Math.abs(out.ra - out.rb) > long * 0.9) {
      if (out.ra > out.rb) out.rb = c("rb", out.rb, round4(out.ra - long * 0.9), 0.5);
      else out.ra = c("ra", out.ra, round4(out.rb - long * 0.9), 0.5);
    }
    if (out.kind === "cone") {
      // A cone needs one end with some width, and its edge cannot be rounder than it is wide.
      if (Math.max(out.ra, out.rb) < THIN * 2) out.ra = c("ra", out.ra, THIN * 2, 0.5);
      out.round = c("round", out.round, 0, round4(Math.max(0, Math.max(out.ra, out.rb) - THIN)));
    }
  } else if (out.kind === "box") {
    out.at = p("at", out.at);
    out.half = out.half.map((v) => c("half", v, THIN, 0.7)) as Vec3;
    out.round = c("round", out.round, 0, Math.min(...out.half));
  } else {
    out.at = p("at", out.at);
    out.thick = c("thick", out.thick, THIN, 0.2);
    out.r = c("r", out.r, out.thick, 0.6);
  }
  if (out.kind !== "limb" && out.kind !== "cone" && out.tilt) out.tilt = out.tilt.map((t) => round4(within(t, -Math.PI, Math.PI))) as Vec3;
  if (changed.length) say(`${at}: ${changed.slice(0, 4).join(", ")}`);
  return out as T;
}

/** The thinnest a shape is anywhere: a melt or a soft edge wider than this would swallow it. */
export function least(s: CreatureShape): number {
  if (s.kind === "ball") return typeof s.r === "number" ? s.r : Math.min(...s.r);
  if (s.kind === "limb") return Math.min(s.ra, s.rb);
  if (s.kind === "cone") return Math.max(s.ra, s.rb);
  if (s.kind === "box") return Math.min(...s.half);
  return s.thick;
}
