// A look at a creature document as it will sculpt (plan/37-creatures.md): what a reader of the numbers cannot
// see. Nothing here changes the document; it says what it measured, in plain words, so whoever wrote it can
// decide. Plain numbers, so a hatchling's tool can run it without a page.
import { shapeBox } from "@egg/schema/creature";
import type { CreatureDoc, CreatureSolid } from "@egg/schema/creature";
import { makeMaterials } from "../materials.ts";
import type { Materials } from "../materials.ts";
import { compileCreature, shapeOf } from "./compile.ts";
import { makeCreature } from "./creature.ts";
import { meet, outward } from "./mesher.ts";
import { field } from "./sdf.ts";
import type { Part, Shape } from "./sdf.ts";
import { unshown } from "./shows.ts";

export { describeCreature } from "./measure.ts";

/** One set of materials for every creature looked at: none of them is ever drawn. */
let mats: Materials | null = null;

const r2 = (v: number): number => Math.round(v * 100) / 100;
const label = (at: string, s: CreatureSolid): string => (s.name ? `${at} "${s.name}"` : at);

type Seen = { s: CreatureSolid; own: Shape; mirror: boolean };
const seen = (s: CreatureSolid, mirror = s.mirror): Seen => ({ s, own: shapeOf(s), mirror });

/** How far clear of `b` the nearest point inside `a` is, on a grid through `a`. Below zero, they overlap. */
function clear(a: Seen, b: Shape): number {
  const [lo, hi] = shapeBox(a.s);
  const n = 7;
  let gap = Infinity;
  for (let i = 0; i <= n; i++) for (let j = 0; j <= n; j++) for (let k = 0; k <= n; k++) {
    const x = lo[0] + ((hi[0] - lo[0]) * i) / n;
    const y = lo[1] + ((hi[1] - lo[1]) * j) / n;
    const z = lo[2] + ((hi[2] - lo[2]) * k) / n;
    if (a.own(x, y, z) > 0) continue;
    gap = Math.min(gap, b(x, y, z), a.mirror ? b(-x, y, z) : Infinity);
  }
  return gap;
}

/** The gap between two solids, looked for from both: a thin one is found from its own side. */
const between = (a: Seen, b: Seen): number => Math.min(clear(a, b.mirror ? (x, y, z) => Math.min(b.own(x, y, z), b.own(-x, y, z)) : b.own), clear(b, a.mirror ? (x, y, z) => Math.min(a.own(x, y, z), a.own(-x, y, z)) : a.own));

/** True when none of a solid's surface is outside the others. */
function buried(a: Seen, others: Shape): boolean {
  const [lo, hi] = shapeBox(a.s);
  const n = 9;
  const skin = Math.max(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) / n;
  let any = false;
  for (let i = 0; i <= n; i++) for (let j = 0; j <= n; j++) for (let k = 0; k <= n; k++) {
    const x = lo[0] + ((hi[0] - lo[0]) * i) / n;
    const y = lo[1] + ((hi[1] - lo[1]) * j) / n;
    const z = lo[2] + ((hi[2] - lo[2]) * k) / n;
    if (Math.abs(a.own(x, y, z)) > skin) continue;
    any = true;
    if (others(x, y, z) > -0.004) return false;
  }
  return any;
}

/** What was measured that the writer may not have meant. Empty when nothing stands out. */
export function inspectCreature(doc: CreatureDoc): string[] {
  const notes: string[] = [];
  const form = compileCreature(doc);
  const all: { at: string; s: CreatureSolid; part: Part }[] = [
    ...doc.body.map((s, i) => ({ at: `body[${i}]`, s, part: form.parts[i]! })),
    ...(doc.head?.parts ?? []).map((s, i) => ({ at: `head.parts[${i}]`, s, part: form.head!.parts[i]! })),
  ];
  const whole = field(all.map((a) => a.part));
  const each = all.map((a) => seen(a.s));
  if (all.length > 1) all.forEach((a, i) => {
    const gap = Math.min(...each.filter((_, j) => j !== i).map((b) => between(each[i]!, b)));
    if (gap > 0.012) notes.push(`${label(a.at, a.s)} touches nothing: it hangs ${r2(gap)} clear of the rest. Move it in to join, or leave it if it is meant to float`);
    else if (buried(each[i]!, field(all.filter((b) => b !== a).map((b) => b.part)))) notes.push(`${label(a.at, a.s)} is wholly inside other solids and will not show`);
  });
  const off = (parts: CreatureSolid[]): number => Math.min(...parts.flatMap((s) => each.map((b) => between(seen(s, false), b))));
  for (const [name, l] of [["arms", doc.arms], ["feet", doc.feet]] as const) {
    if (!l) continue;
    const gap = off(l.parts);
    if (gap > 0.012 && !l.float) notes.push(`${name}: ${r2(gap)} clear of the body. Set "float": true if they hang in the air, or move them in to touch`);
    if (name === "feet") {
      const low = Math.min(...l.parts.map((s) => shapeBox(s)[0][1]));
      if (low > 0.04) notes.push(`feet: they stop ${r2(low)} above the floor (y = 0)`);
    }
  }
  if (doc.tail) {
    const gap = off(doc.tail.parts);
    if (gap > 0.012) notes.push(`tail: ${r2(gap)} clear of the body`);
  }
  if (doc.eyes) {
    const hit = meet(whole, [doc.eyes.x, doc.eyes.y, 1.2], [0, 0, -1]);
    if (!hit) notes.push(`eyes: seen from the front there is no body at x ${doc.eyes.x}, y ${doc.eyes.y}, so they would hang in the air`);
    else if (outward(whole, hit)[2] < 0.25) notes.push("eyes: the surface there faces sideways or up, so they will be hard to see from the front. Bring them toward the middle");
  }
  if (doc.mouth && !meet(whole, [0, doc.mouth.y, 1.2], [0, 0, -1])) notes.push(`mouth: there is no body in the middle at y ${doc.mouth.y}`);
  if (doc.collar !== undefined && !meet(whole, [1, doc.collar, -0.02], [-1, 0, 0])) notes.push(`collar: there is no body at y ${doc.collar} to put it round`);
  // Every move has to show on it (plan/37-creatures.md, Moves): it is built and put through each, with no GPU.
  try {
    notes.push(...unshown(() => makeCreature(doc, 2, (mats ??= makeMaterials()))).map((n) => `moves: ${n}. Hang what it is drawn with from "body" or a limb, not "root"`));
  } catch {
    // What could not be built is said by the clamp and the notes above.
  }
  return notes;
}
