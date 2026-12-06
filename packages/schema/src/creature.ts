// A creature as a document (plan/37-creatures.md): the contract between the hatchling tool that writes one, the
// shell that sculpts it, and the network that keeps a person's figure. No imports but the look and the solids,
// and no zod, so the world page takes it by subpath.
import { checkLook, type CreatureLook } from "./creature-look.ts";
import { clampTrail, type CreatureTrail } from "./creature-trail.ts";
import { colour, CREATURE_BOX, fit, flipped, least, middle, moved, num, paints, reach, solids, UNSET, vec, within } from "./creature-solid.ts";
import type { CreaturePaint, CreatureShape, CreatureSolid, Say, Vec3 } from "./creature-solid.ts";

export { CREATURE_BOX, CREATURE_SHAPES, moved as movedShape, reach as shapeBox } from "./creature-solid.ts";
export type { CreaturePaint, CreatureShape, CreatureSolid, Vec3 } from "./creature-solid.ts";
export { clampTrail, TRAIL_FILLS, TRAIL_RIBBONS, TRAIL_SHAPES, TRAIL_WAYS } from "./creature-trail.ts";
export type { CreatureTrail, TrailFill, TrailShape, TrailWay } from "./creature-trail.ts";

/** Every creature can be shown doing each of these. */
export const CREATURE_MOVES = ["stand", "walk", "run", "fly", "jump", "wave", "cheer", "dance", "sit", "sleep", "talk"] as const;
export type CreatureMove = (typeof CREATURE_MOVES)[number];
/** Done once and over, where the others go on until another is asked for. */
export const CREATURE_ONCE: readonly CreatureMove[] = ["jump", "wave", "cheer"];

/** Where on a creature something can hang: a flat part, a thing held. Every creature has every one. */
export const CREATURE_ANCHORS = ["root", "body", "head", "armL", "armR", "footL", "footR", "tail"] as const;
export type CreatureAnchor = (typeof CREATURE_ANCHORS)[number];

/**
 * How it gets about. `trot` sits like a puppy and runs on all fours. `amble` stands on four legs. `stride` walks
 * on two with its arms swinging. `waddle` rocks from foot to foot, arms held out like wings. `scurry` is low and
 * quick. `hop` goes in bounds, feet or none. `glide` takes no steps: it slides, or floats when it has `hover`.
 */
export const CREATURE_GAITS = ["trot", "amble", "stride", "waddle", "scurry", "hop", "glide"] as const;
export type CreatureGait = (typeof CREATURE_GAITS)[number];

export const CREATURE_LIMITS = { bytes: 64 * 1024, owned: 50, name: 48, body: 24, head: 16, limb: 6, tail: 8, paints: 24 } as const;

/** A pack creature by its name, or a made one as `own:<id>`. */
export type CreatureRef = string;
export const OWN_CREATURE = "own:";
export const BUILT_IN_ANIMALS = ["puppy", "kitten", "bunny", "fox", "hamster"] as const;

/** Older workspaces and accounts can still carry these references. */
const RETIRED_CREATURES: Readonly<Record<string, CreatureRef>> = {
  chick: "hamster",
  duckling: "bunny",
  penguin: "kitten",
  owl: "fox",
  bluebird: "puppy",
  yolky: "pebbo",
  peeps: "blub",
  embry: "rimo",
};

export function activeCreatureRef(ref: CreatureRef): CreatureRef {
  return Object.hasOwn(RETIRED_CREATURES, ref) ? RETIRED_CREATURES[ref]! : ref;
}
/** A number from text, well stirred, so texts that differ by a letter land far apart. */
function stirred(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
}
/**
 * The body of a helper that never chose one: every figure is scored against the seed and the highest is it, so a
 * figure added to the list takes only the helpers it wins and every other stays who it was. Empty for an empty list.
 * Here, not in the shell, so that the daemon names the same body the room draws.
 */
export function unchosenFigure(seed: string, among: readonly CreatureRef[]): CreatureRef {
  let best = "", top = -1;
  for (const ref of among) {
    const score = stirred(`${ref}\n${seed}`);
    if (score > top || (score === top && ref < best)) { best = ref; top = score; }
  }
  return best;
}
export const ownCreatureId = (ref: CreatureRef): string | null => (ref.startsWith(OWN_CREATURE) ? ref.slice(OWN_CREATURE.length) : null);
/** A made creature's id: 16 of a-z and 2-7, the same in an egg and on the network, so `own:<id>` means one thing everywhere. */
export const CREATURE_ID = /^[a-z2-7]{16}$/;
/** What a reference may be: a pack creature's name, or `own:` and a made one's id. */
export const CREATURE_REF = /^(own:[a-z2-7]{16}|[a-z][a-z0-9-]{0,31})$/;
export const isCreatureRef = (v: unknown): v is CreatureRef => typeof v === "string" && CREATURE_REF.test(v);
/** A new made creature's id. */
export function newCreatureId(): string {
  const abc = "abcdefghijklmnopqrstuvwxyz234567";
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return [...bytes].map((b) => abc[b & 31]).join("");
}

/**
 * A pair of limbs, written on the right (+x) and mirrored. `pivot` is the shoulder or hip it turns about, `tip`
 * the hand or the toe. `float` is a pair that hangs in the air beside the body and follows it.
 */
export type CreatureLimb = { pivot: Vec3; tip: Vec3; float: boolean; parts: CreatureSolid[] };

/**
 * How it moves, each 1 when left alone. `speed` is its tempo, `bounce` how far it leaves the floor, `sway` how
 * much it rocks and turns, `swing` how far its arms go, `squash` how soft it is (0 is a hard thing). `lean` is
 * how it holds itself, forward in radians. `hover` is how high it hangs over the floor when it stands.
 */
export type CreatureTune = { gait: CreatureGait; speed: number; bounce: number; sway: number; swing: number; squash: number; lean: number; hover: number };

export type CreatureDoc = {
  v: 1;
  id: string;
  name: string;
  /** The small PNG kept with the creature for the body picker. */
  thumbnail?: string;
  /** Its owner lets anyone who meets it take a copy. Closed when not said. */
  open: boolean;
  /** What it was made after, when it began as a copy of another's or from a model: a credit, kept through changes. */
  after?: { name: string; by?: string };
  look: CreatureLook;
  /** The trunk: solids melted into one, each into those before it. */
  body: CreatureSolid[];
  /** A head that turns on its neck at `pivot`. Left out, the head is part of the body. */
  head?: { pivot: Vec3; parts: CreatureSolid[] };
  paints: CreaturePaint[];
  /** Seen from the front and set on the surface. `x` 0 is one eye in the middle. Left out, it has none. */
  eyes?: { x: number; y: number; r: number };
  /** A mouth that smiles and talks, at this height on the front. */
  mouth?: { y: number };
  arms?: CreatureLimb;
  feet?: CreatureLimb;
  tail?: { pivot: Vec3; speed: number; swing: number; parts: CreatureSolid[]; paints: CreaturePaint[] };
  /** Where a wing joins the right side. With no colour they are pearl. `size` is 1 for the usual wing. Left out, it flies without wings. */
  wings?: { at: Vec3; size: number; colour?: string; tip?: string };
  /** The height of a collar in the egg's colour. */
  collar?: number;
  move: CreatureTune;
  /** What it leaves behind it as it moves about. Left out, it takes one that follows from its body. */
  trail?: CreatureTrail;
  /** How tall it stands at each stage, newly hatched to soaring. */
  sizes: [number, number, number, number];
};

/** A creature as a file: its document, as text. */
export const CREATURE_FILE = { ext: ".creature.json", type: "application/json" } as const;

/** A thumbnail is stored as an inline PNG on a custom creature and as a file for Egg's own. */
export const CREATURE_THUMBNAIL_SIZE = 128;
const PNG_URL = "data:image/png;base64,";
const THUMBNAIL_LIMIT = 48 * 1024;

export function creatureThumbnailOf(value: unknown): string | undefined {
  if (typeof value !== "string" || value.length > THUMBNAIL_LIMIT || !value.startsWith(PNG_URL)) return;
  const data = value.slice(PNG_URL.length);
  if (data.length < 32 || data.length % 4 !== 0 || !/^[A-Za-z0-9+/]+={0,2}$/.test(data)) return;
  const head = atob(data.slice(0, 32));
  if (head.length < 24 || !head.startsWith("\x89PNG\r\n\x1a\n\x00\x00\x00\x0dIHDR")) return;
  const size = new DataView(Uint8Array.from(head, (ch) => ch.charCodeAt(0)).buffer);
  if (size.getUint32(16) === CREATURE_THUMBNAIL_SIZE && size.getUint32(20) === CREATURE_THUMBNAIL_SIZE) return value;
}

/**
 * A copy of someone's creature for a new owner: it has no id until it is kept, it is closed until its new owner
 * opens it, and it says what it was made after. `by` is whose it was.
 */
export function copyCreature(doc: CreatureDoc, by?: string): CreatureDoc {
  const copy = JSON.parse(JSON.stringify(doc)) as CreatureDoc;
  const who = by?.trim().slice(0, CREATURE_LIMITS.name);
  return { ...copy, id: "", open: false, after: doc.after ?? { name: doc.name || "a creature", ...(who ? { by: who } : {}) } };
}

export const CREATURE_SIZES: CreatureDoc["sizes"] = [0.52, 0.68, 0.74, 0.8];
export const CREATURE_TUNE: CreatureTune = { gait: "hop", speed: 1, bounce: 1, sway: 1, swing: 1, squash: 1, lean: 0, hover: 0 };

const KNOWN = ["v", "id", "name", "thumbnail", "open", "after", "look", "body", "head", "paints", "eyes", "mouth", "arms", "feet", "tail", "wings", "collar", "move", "trail", "sizes"];
const COAT = "#FFC94D";
type Raw = Record<string, unknown>;
const obj = (v: unknown): Raw | null => (v && typeof v === "object" && !Array.isArray(v) ? (v as Raw) : null);
const r4 = (v: number): number => Math.round(v * 10000) / 10000;
const point = (v: Vec3, k: number, d: Vec3): Vec3 => [r4(v[0] * k + d[0]), r4(v[1] * k + d[1]), r4(v[2] * k + d[2])];
const inBox = (v: Vec3): Vec3 => [r4(within(v[0], -CREATURE_BOX.x, CREATURE_BOX.x)), r4(within(v[1], 0, CREATURE_BOX.y)), r4(within(v[2], CREATURE_BOX.back, CREATURE_BOX.front))];
const start = (s: CreatureShape): Vec3 => (s.kind === "limb" || s.kind === "cone" ? s.a : s.at);
const end = (s: CreatureShape): Vec3 => (s.kind === "limb" || s.kind === "cone" ? s.b : s.at);
/** Where a limb's first solid joins the body, and where its last one ends: a round one is taken top to bottom. */
const root = (s: CreatureShape): Vec3 => (s.kind === "limb" || s.kind === "cone" ? [...s.a] : [s.at[0], r4(reach(s)[1][1]), s.at[2]]);
const far = (s: CreatureShape): Vec3 => (s.kind === "limb" || s.kind === "cone" ? [...s.b] : [s.at[0], r4(reach(s)[0][1]), r4(reach(s)[1][2])]);

/** One number of a tuning, said when it was out of range. */
function tuned(raw: unknown, name: string, lo: number, hi: number, fallback: number, say: Say): number {
  if (raw === undefined || raw === null) return fallback;
  const n = num(raw);
  if (n === null) return (say(`move.${name}: not a number, used ${fallback}`), fallback);
  const w = r4(within(n, lo, hi));
  if (w !== r4(n)) say(`move.${name}: ${n} brought to ${w} (it goes from ${lo} to ${hi})`);
  return w;
}

/** A pair of limbs as written, on the right side. Null when there is nothing to sculpt. */
function limb(raw: unknown, at: string, coat: string, say: Say): CreatureLimb | null {
  if (raw === undefined || raw === null) return null;
  const r = obj(raw);
  if (!r) return (say(`${at}: not a pair of limbs, left out`), null);
  let parts = solids(r.parts, `${at}.parts`, CREATURE_LIMITS.limb, coat, say).map((p) => ({ ...p, mirror: false }));
  if (!parts.length) return (say(`${at}: no solids, so it has none`), null);
  let pivot = vec(r.pivot);
  let tip = vec(r.tip);
  // Written on the left: moved to the right, which is where a pair is sculpted.
  if (parts.reduce((sum, p) => sum + middle(p)[0], 0) < -0.001) {
    parts = parts.map(flipped);
    if (pivot) pivot = [-pivot[0], pivot[1], pivot[2]];
    if (tip) tip = [-tip[0], tip[1], tip[2]];
    say(`${at}: written on the left, moved to the right (a pair is written once, on +x)`);
  }
  if (!pivot) say(`${at}.pivot: missing, taken from where its first solid starts`);
  if (!tip) say(`${at}.tip: missing, taken from where its last solid ends`);
  return { pivot: pivot ?? root(parts[0]!), tip: tip ?? far(parts[parts.length - 1]!), float: r.float === true, parts };
}

/** Brings anything into a document that can be sculpted, and says what it changed. Never refuses. */
export function clampCreature(raw: unknown): { doc: CreatureDoc; fixed: string[]; fallbackBody?: true } {
  const fixed: string[] = [];
  const say: Say = (what) => void fixed.push(what);
  let given = raw;
  if (typeof raw === "string") {
    try {
      given = JSON.parse(raw);
    } catch {
      given = null;
    }
  }
  const r = obj(given) ?? {};
  if (!obj(given)) say("not a document: made a round one to start from");
  const unknown = Object.keys(r).filter((k) => !KNOWN.includes(k));
  if (unknown.length) say(`unknown: ${unknown.slice(0, 8).join(", ")}, dropped`);

  const first = Array.isArray(r.body) ? obj(r.body.find((p) => obj(p) && typeof (obj(p)!.colour ?? obj(p)!.color) === "string")) : null;
  const coat = first ? colour(first.colour ?? first.color, COAT, "body", () => {}) : COAT;
  let body = solids(r.body, "body", CREATURE_LIMITS.body, coat, say);
  const h = obj(r.head);
  if (r.head !== undefined && r.head !== null && !h) say("head: not a head, left out");
  let headParts = h ? solids(h.parts, "head.parts", CREATURE_LIMITS.head, coat, say) : [];
  let neck = h ? vec(h.pivot) : null;
  if (!body.length && headParts.length) {
    say("body: empty, so the head is the whole body");
    body = headParts;
    headParts = [];
  }
  const fallbackBody = !body.length;
  if (fallbackBody) {
    if (obj(given)) say("body: nothing to sculpt, gave it a round body");
    body = [{ kind: "ball", at: [0, 0.4, 0], r: [0.4, 0.4, 0.38], colour: coat, melt: 0.05, mirror: false }];
  }
  // A solid on both sides is written on the right.
  const right = <T extends CreatureShape & { mirror: boolean }>(list: T[], at: string): T[] => list.map((p, i) => {
    if (!p.mirror || middle(p)[0] >= 0) return p;
    say(`${at}[${i}]: mirrored but written on the left, moved to the right`);
    return flipped(p);
  });
  body = right(body, "body");
  headParts = right(headParts, "head.parts");
  let skin = right(paints(r.paints, "paints", CREATURE_LIMITS.paints, say), "paints");
  let arms = limb(r.arms, "arms", coat, say);
  let feet = limb(r.feet, "feet", coat, say);
  const t = obj(r.tail);
  if (r.tail !== undefined && r.tail !== null && !t) say("tail: not a tail, left out");
  let tailParts = t ? solids(t.parts, "tail.parts", CREATURE_LIMITS.tail, coat, say).map((p) => ({ ...p, mirror: false })) : [];
  let tailPaints = t ? paints(t.paints, "tail.paints", 6, say).map((p) => ({ ...p, mirror: false })) : [];
  let tailPivot = t ? vec(t.pivot) : null;
  if (t && !tailParts.length) say("tail: no solids, so it has none");

  // One size and one place for everything: `k` and `d` are how far it has all been grown and moved so far.
  let k = 1;
  const d: Vec3 = [0, 0, 0];
  let fitted = false;
  const told = new Set<string>();
  const once = (key: string, what: string) => {
    if (!told.has(key)) say(what);
    told.add(key);
  };
  const mirrored = (p: CreatureShape) => (p as CreatureSolid).mirror;
  const measure = () => {
    const lo: Vec3 = [Infinity, Infinity, Infinity];
    const hi: Vec3 = [-Infinity, -Infinity, -Infinity];
    const trunk: [number, number] = [Infinity, -Infinity];
    const take = (list: CreatureShape[], both: (p: CreatureShape) => boolean, core = false) => list.forEach((p) => {
      const [a, b] = reach(p, both(p));
      for (let i = 0; i < 3; i++) {
        lo[i] = Math.min(lo[i]!, a[i]!);
        hi[i] = Math.max(hi[i]!, b[i]!);
      }
      if (core) {
        trunk[0] = Math.min(trunk[0], a[0]);
        trunk[1] = Math.max(trunk[1], b[0]);
      }
    });
    take(body, mirrored, true);
    take(headParts, mirrored, true);
    take(arms?.parts ?? [], () => true);
    take(feet?.parts ?? [], () => true);
    take(tailParts, () => false);
    return { lo, hi, cx: (trunk[0] + trunk[1]) / 2 };
  };
  const apply = (kk: number, dd: Vec3) => {
    const still = kk === 1 && !dd[0] && !dd[1] && !dd[2];
    const set = <T extends CreatureShape & { colour: string }>(list: T[], at: string): T[] => list.map((p, i) => {
      const here = `${at}[${i}]`;
      const out = fit(still ? p : moved(p, kk, dd), here, say);
      if ("melt" in out) {
        const most = Math.max(0.004, Math.min(0.2, least(out)));
        const asked = out.melt as number;
        // One that says no melt takes the usual, or as much as it is thick.
        const melt = asked === UNSET ? r4(Math.min(0.05, most * 0.8)) : r4(within(asked * kk, 0.004, most));
        if (asked !== UNSET && Math.abs(melt - asked * kk) > 1e-4) say(`${here}: melt ${r4(asked * kk)} brought to ${melt} (more than the solid is thick would swallow it)`);
        (out as unknown as CreatureSolid).melt = melt;
      } else (out as unknown as CreaturePaint).soft = r4(within((out as unknown as CreaturePaint).soft * kk, 0.004, 0.2));
      return out;
    });
    body = set(body, "body");
    headParts = set(headParts, "head.parts");
    skin = set(skin, "paints");
    tailParts = set(tailParts, "tail.parts");
    tailPaints = set(tailPaints, "tail.paints");
    if (arms) arms.parts = set(arms.parts, "arms.parts");
    if (feet) feet.parts = set(feet.parts, "feet.parts");
    for (let i = 0; i < 3; i++) d[i] = d[i]! * kk + dd[i]!;
    k *= kk;
    fitted = true;
  };
  // Written at a creature's own size, each number is brought into range first, so one slip does not set the
  // size of everything. Written at some other size (in centimetres, say), it is brought to size first.
  const near = [...body, ...headParts, ...(arms?.parts ?? []), ...(feet?.parts ?? []), ...tailParts].every((p) => [start(p), end(p)].every((v) => v.every((n) => Math.abs(n) <= 3)));
  if (near) apply(1, [0, 0, 0]);
  for (let pass = 0; pass < 3; pass++) {
    const { lo, hi, cx } = measure();
    const tall = hi[1] - lo[1];
    let kk = tall < 0.5 || tall > 1.4 ? 1 / tall : 1;
    const sx = Math.abs(cx * kk) > 0.06 ? cx : 0;
    const wide = Math.max(hi[0] - sx, sx - lo[0]) * kk;
    const room = Math.min(1, (CREATURE_BOX.x - 0.02) / wide, (CREATURE_BOX.front - CREATURE_BOX.back - 0.04) / ((hi[2] - lo[2]) * kk));
    kk = Math.abs(kk * room - 1) < 0.005 ? 1 : kk * room;
    const dd: Vec3 = [-sx * kk, Math.abs(lo[1] * kk) > 0.02 ? -lo[1] * kk : 0, 0];
    if (lo[2] * kk < CREATURE_BOX.back + 0.02 || hi[2] * kk > CREATURE_BOX.front - 0.02) dd[2] = (CREATURE_BOX.front + CREATURE_BOX.back) / 2 - ((lo[2] + hi[2]) / 2) * kk;
    if (kk === 1 && !dd[0] && !dd[1] && !dd[2]) break;
    if (kk !== 1) once("size", room < 1 ? `it was too wide or too deep to be one unit tall: made as large as fits, ${r4(tall * kk)} tall` : `it was ${r4(tall)} tall: made one unit tall, which is what a creature is written in`);
    if (dd[0]) once("x", "it stood off to one side: moved to the middle (x = 0)");
    if (dd[1]) once("y", `its lowest point was at y = ${r4(lo[1] * kk)}: put on the floor (y = 0). Use move.hover for one that floats`);
    if (dd[2]) once("z", "it reached out of the front or the back: moved to fit");
    apply(kk, dd);
  }
  if (!fitted) apply(1, [0, 0, 0]);
  const whole = measure();
  const top = r4(Math.max(0.2, whole.hi[1]));
  const wide = Math.max(-whole.lo[0], whole.hi[0]);
  const place = (l: CreatureLimb | null, at: string): CreatureLimb | undefined => {
    if (!l) return undefined;
    const parts = l.parts;
    let pivot = inBox(point(l.pivot, k, d));
    let tip = inBox(point(l.tip, k, d));
    if (Math.hypot(pivot[0] - tip[0], pivot[1] - tip[1], pivot[2] - tip[2]) < 0.03) {
      pivot = root(parts[0]!);
      tip = far(parts[parts.length - 1]!);
      say(`${at}: its pivot and its tip were the same place, taken from its solids`);
    }
    return { pivot, tip, float: l.float, parts };
  };
  // The look is its own clamp's: what it changed is said with the rest. Its flat parts hang from the anchors.
  const looked = checkLook(r.look, CREATURE_ANCHORS);
  looked.fixed.forEach(say);
  const doc: CreatureDoc = {
    v: 1,
    id: typeof r.id === "string" ? r.id.replace(/[^A-Za-z0-9_-]/g, "").slice(0, 32) : "",
    name: typeof r.name === "string" ? r.name.trim().slice(0, CREATURE_LIMITS.name) : "",
    open: r.open === true,
    look: looked.look,
    body,
    paints: skin,
    move: { ...CREATURE_TUNE },
    sizes: [...CREATURE_SIZES],
  };
  const from = obj(r.after);
  if (from && typeof from.name === "string" && from.name.trim()) {
    doc.after = { name: from.name.trim().slice(0, CREATURE_LIMITS.name) };
    if (typeof from.by === "string" && from.by.trim()) doc.after.by = from.by.trim().slice(0, CREATURE_LIMITS.name);
  } else if (r.after !== undefined && r.after !== null) say("after: not a credit (a name, and who by), left out");
  if (headParts.length) {
    const under = headParts.reduce((y, p) => Math.min(y, reach(p)[0][1]), Infinity);
    doc.head = { pivot: neck ? inBox(point(neck, k, d)) : [0, r4(Math.max(0, under + 0.03)), r4(middle(headParts[0]!)[2])], parts: headParts };
    if (!neck) say("head.pivot: missing, put at the bottom of the head");
  }
  const armsAt = place(arms, "arms");
  const feetAt = place(feet, "feet");
  if (armsAt) doc.arms = armsAt;
  if (feetAt) doc.feet = feetAt;
  if (tailParts.length) {
    const pivot = tailPivot ? inBox(point(tailPivot, k, d)) : [...start(tailParts[0]!)] as Vec3;
    if (!tailPivot) say("tail.pivot: missing, taken from where its first solid starts");
    doc.tail = { pivot, speed: r4(within(num(t!.speed) ?? 2.2, 0.3, 14)), swing: r4(within(num(t!.swing) ?? 0.25, 0, 0.8)), parts: tailParts, paints: tailPaints };
  }

  const e = obj(r.eyes);
  if (r.eyes !== undefined && r.eyes !== null && !e) say("eyes: not eyes, so it has none");
  if (e) {
    const rad = r4(within(Math.abs(num(e.r) ?? 0.045) * k, 0.02, 0.12));
    let x = r4(within(Math.abs((num(e.x) ?? 0.14) * k), 0, 0.45));
    if (x > 0 && x < rad) {
      say(`eyes.x: ${x} is nearer than the eyes are wide, so they would overlap: set to ${r4(rad * 1.1)} (0 is one eye)`);
      x = r4(rad * 1.1);
    }
    const y = (num(e.y) ?? top * 0.68) * k + d[1];
    const held = r4(within(y, rad, Math.max(rad, top - rad)));
    if (Math.abs(held - y) > 1e-4) say(`eyes.y: ${r4(y)} is off the body, brought to ${held}`);
    doc.eyes = { x, y: held, r: rad };
  }
  const m = obj(r.mouth) ?? (num(r.mouth) !== null ? { y: r.mouth } : null);
  if (r.mouth !== undefined && r.mouth !== null && !m) say("mouth: not a mouth, so it has none");
  if (m) {
    let y = r4(within((num(m.y) ?? top * 0.5) * k + d[1], 0.03, top));
    if (doc.eyes && y > doc.eyes.y - doc.eyes.r * 1.2) {
      const under = r4(Math.max(0.03, doc.eyes.y - doc.eyes.r * 2.4));
      say(`mouth.y: ${y} is not under the eyes, brought to ${under}`);
      y = under;
    }
    doc.mouth = { y };
  }
  const w = obj(r.wings);
  if (r.wings !== undefined && r.wings !== null && r.wings !== false && !w) say("wings: not wings, so it has none");
  if (w) {
    const at = vec(w.at);
    const joined = at ? inBox(point([Math.abs(at[0]), at[1], at[2]], k, d)) : ([r4(Math.min(0.3, wide * 0.6)), r4(top * 0.5), -0.1] as Vec3);
    doc.wings = { at: joined, size: r4(within(num(w.size) ?? 1, 0.4, 1.5)) };
    if (w.colour ?? w.color) doc.wings.colour = colour(w.colour ?? w.color, coat, "wings.colour", say);
    if (w.tip) doc.wings.tip = colour(w.tip, doc.wings.colour ?? "#FFFFFF", "wings.tip", say);
  }
  const collar = num(r.collar);
  if (collar !== null) doc.collar = r4(within(collar * k + d[1], 0.08, top));

  const mv = obj(r.move) ?? {};
  if (r.move !== undefined && r.move !== null && !obj(r.move)) say("move: not a way of moving, left as it comes");
  const hover = tuned(mv.hover, "hover", 0, 0.5, 0, say);
  const asked = typeof mv.gait === "string" ? mv.gait.toLowerCase() : null;
  const footless: CreatureGait = hover > 0.03 ? "glide" : "hop";
  let gait: CreatureGait = (CREATURE_GAITS as readonly string[]).includes(asked ?? "") ? (asked as CreatureGait) : doc.feet ? (doc.arms ? "stride" : "waddle") : footless;
  if (asked !== null && asked !== gait) say(`move.gait: ${JSON.stringify(mv.gait)} is not one of ${CREATURE_GAITS.join(", ")}, used ${gait}`);
  if (mv.gait !== undefined && asked === null) say(`move.gait: not a gait, used ${gait}`);
  const needs = gait === "trot" || gait === "amble" ? (doc.feet && doc.arms ? null : "four legs (arms and feet)") : gait === "stride" || gait === "waddle" || gait === "scurry" ? (doc.feet ? null : "feet") : null;
  if (needs) {
    const instead: CreatureGait = doc.feet ? "stride" : footless;
    say(`move.gait: ${gait} needs ${needs}, which it has not: used ${instead}`);
    gait = instead;
  }
  doc.move = { gait, speed: tuned(mv.speed, "speed", 0.5, 2, 1, say), bounce: tuned(mv.bounce, "bounce", 0, 2, 1, say), sway: tuned(mv.sway, "sway", 0, 2, 1, say), swing: tuned(mv.swing, "swing", 0, 2, 1, say), squash: tuned(mv.squash, "squash", 0, 2, 1, say), lean: tuned(mv.lean, "lean", -0.3, 0.5, 0, say), hover };

  const trail = clampTrail(r.trail, say);
  if (trail) doc.trail = trail;

  if (r.sizes !== undefined && r.sizes !== null) {
    const list = Array.isArray(r.sizes) ? r.sizes.map(num) : [];
    if (list.length !== 4 || list.some((n) => n === null)) say("sizes: not four heights, used the usual ones");
    else {
      let last = 0.3;
      const sizes = (list as number[]).map((n) => (last = r4(within(n, last, 1.2)))) as CreatureDoc["sizes"];
      if (sizes.some((n, i) => n !== r4(list[i]!))) say(`sizes: brought to ${sizes.join(", ")} (each from 0.3 to 1.2, never smaller than the stage before)`);
      doc.sizes = sizes;
    }
  }
  if (JSON.stringify(doc).length > CREATURE_LIMITS.bytes) {
    doc.look = checkLook({ ...doc.look, flats: [] }, CREATURE_ANCHORS).look;
    say(`it was over ${CREATURE_LIMITS.bytes / 1024} KB: its flat parts were left out`);
  }
  const thumbnail = creatureThumbnailOf(r.thumbnail);
  if (thumbnail) doc.thumbnail = thumbnail;
  else if (r.thumbnail !== undefined) say("thumbnail: expected a small 128 × 128 PNG");
  if (fixed.length > 60) fixed.splice(60, fixed.length - 60, `and ${fixed.length - 60} more`);
  return fallbackBody ? { doc, fixed, fallbackBody: true } : { doc, fixed };
}
