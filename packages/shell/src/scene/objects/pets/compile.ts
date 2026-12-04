// A creature document (plan/37-creatures.md) turned into a form the sculptor and the rig already know. Plain
// numbers, so it runs and tests without a GPU, and a hatchling's tool can run it to look at what it wrote.
import { movedShape, shapeBox } from "@egg/schema/creature";
import type { CreatureDoc, CreatureLimb, CreaturePaint, CreatureShape, CreatureSolid } from "@egg/schema/creature";
import type { Box, Form, Limb } from "./form.ts";
import { meet } from "./mesher.ts";
import { ball, box, cone, field, limb, ring } from "./sdf.ts";
import type { Paint, Part, Shape, V3 } from "./sdf.ts";
import { CELL } from "./cell.ts";

/** One written shape as a distance field. */
export function shapeOf(s: CreatureShape): Shape {
  if (s.kind === "ball") return ball(s.at, s.r, s.tilt);
  if (s.kind === "limb") return limb(s.a, s.b, s.ra, s.rb);
  if (s.kind === "box") return box(s.at, s.half, s.round, s.tilt);
  if (s.kind === "cone") return cone(s.a, s.b, s.ra, s.rb, s.round);
  return ring(s.at, s.r, s.thick, s.tilt);
}

const solid = (s: CreatureSolid): Part => ({ shape: shapeOf(s), color: s.colour, k: s.melt, mirror: s.mirror });
const laid = (p: CreaturePaint): Paint => ({ shape: shapeOf(p), color: p.colour, soft: p.soft, mirror: p.mirror });

/** The box a set of solids is sculpted in: all of them, their melt, and room for the grid round the outside. */
function around(list: CreatureSolid[]): Box {
  const lo: [number, number, number] = [Infinity, Infinity, Infinity];
  const hi: [number, number, number] = [-Infinity, -Infinity, -Infinity];
  for (const s of list) {
    const [a, b] = shapeBox(s, s.mirror);
    for (let i = 0; i < 3; i++) {
      lo[i] = Math.min(lo[i]!, a[i]! - s.melt * 0.3);
      hi[i] = Math.max(hi[i]!, b[i]! + s.melt * 0.3);
    }
  }
  const pad = CELL * 3;
  return [[lo[0] - pad, lo[1] - pad, lo[2] - pad], [hi[0] + pad, hi[1] + pad, hi[2] + pad]];
}

/** A document as a form. The document is taken as clamped: `clampCreature` is what makes it safe to sculpt. */
export function compileCreature(doc: CreatureDoc): Form {
  const parts = doc.body.map(solid);
  const head = doc.head ? { pivot: doc.head.pivot as V3, parts: doc.head.parts.map(solid) } : undefined;
  const dist = field([...parts, ...(head?.parts ?? [])]);
  const whole = around([...doc.body, ...(doc.head?.parts ?? [])]);
  const top = whole[1][1] - CELL * 3;
  const gait = doc.move.gait;

  // A body with no arms or no feet still has the places they would be, so a flat part or a thing held can hang there.
  const side = meet(dist, [1.2, top * 0.5, 0], [-1, 0, 0])?.[0] ?? 0.25;
  const pair = (l: CreatureLimb | undefined, pivot: V3, tip: V3): Limb => (l ? { pivot: l.pivot, tip: l.tip, parts: l.parts.map(solid), float: l.float } : { pivot, tip, parts: [] });
  const arms = pair(doc.arms, [side * 0.92, top * 0.5, 0.04], [side + 0.06, top * 0.32, 0.1]);
  const feet = pair(doc.feet, [Math.min(0.14, side * 0.5), 0.1, 0.02], [Math.min(0.14, side * 0.5), 0.02, 0.14]);
  // One that sits and runs on all fours brings its hips in under its rump as it gets up.
  if (gait === "trot" && doc.feet) feet.haunch = [feet.pivot[0] * 0.85, Math.max(0.06, feet.pivot[1] * 0.35), feet.pivot[2] - 0.1];

  const form: Form = {
    parts,
    gait,
    arms,
    feet,
    paints: doc.paints.map(laid),
    eyes: doc.eyes ?? { x: 0.14, y: top * 0.68, r: 0.045, none: true },
    wing: doc.wings ? { at: doc.wings.at, color: doc.wings.colour, tip: doc.wings.tip, size: doc.wings.size ?? 1 } : { at: [side * 0.8, top * 0.5, -0.1], none: true },
    top,
    tune: { speed: doc.move.speed, bounce: doc.move.bounce, sway: doc.move.sway, swing: doc.move.swing, squash: doc.move.squash, lean: doc.move.lean, hover: doc.move.hover },
    sizes: doc.sizes,
    boxes: { body: around(doc.body) },
  };
  if (head) {
    form.head = head;
    form.boxes!.head = around(doc.head!.parts);
  }
  if (doc.mouth) form.mouth = doc.mouth.y;
  if (doc.collar !== undefined) form.neck = doc.collar;
  if (doc.arms) form.boxes!.arm = around(doc.arms.parts);
  if (doc.feet) form.boxes!.foot = around(doc.feet.parts);
  if (doc.tail) {
    // A tail is sculpted about its own root, which is where it wags from.
    const [x, y, z] = doc.tail.pivot;
    const back = <T extends CreatureShape>(s: T): T => movedShape(s, 1, [-x, -y, -z]);
    const own = doc.tail.parts.map(back);
    form.tail = { pivot: doc.tail.pivot, parts: own.map(solid), paints: doc.tail.paints.map(back).map(laid), speed: doc.tail.speed, swing: doc.tail.swing };
    form.boxes!.tail = around(own);
  }
  return form;
}
