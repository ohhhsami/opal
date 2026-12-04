// A creature's body, built from its sculpture: the pieces that move, the things it holds, and the places
// something can hang from. `pet.ts` brings it to life.
import type { Acts } from "./act.ts";
import type { CreatureAnchor } from "@egg/schema/creature";
import { CapsuleGeometry, Group, Mesh, Object3D, Vector3 } from "three/webgpu";
import { GEO } from "../geometry.ts";
import type { Materials } from "../materials.ts";
import { makeFace } from "./face.ts";
import type { Face } from "./face.ts";
import { meet } from "./mesher.ts";
import { wing } from "./sculpt.ts";
import type { Sculpt } from "./sculpt.ts";

/** How tall a hatchling stands at each stage. A newly hatched one is small, and stands on its own. */
export const HEIGHT = [0, 0.52, 0.68, 0.74, 0.8];
const WINGSPAN = [0, 0, 0, 0.8, 1.1];
/** The height of the hips: the trunk leans and rocks about here, and the feet stay on the floor. */
export const HIP = 0.12;

const PEN = new CapsuleGeometry(0.024, 0.15, 6, 12).translate(0, 0.07, 0);
/** A game pad: a short wide grip, lying across both hands, with two buttons on top. */
const PAD = new CapsuleGeometry(0.038, 0.13, 6, 12).rotateZ(Math.PI / 2);
const KNOB = new CapsuleGeometry(0.017, 0.004, 4, 8);
/** A receiver: an upright grip with a round cup at each end, one at the ear and one by the mouth. */
const GRIP = new CapsuleGeometry(0.034, 0.24, 6, 12);
const CUP = new CapsuleGeometry(0.052, 0.02, 6, 14).rotateZ(Math.PI / 2);
const UP = new Vector3(0, 1, 0);

const shadowed = (m: Mesh): Mesh => {
  m.castShadow = true;
  return m;
};

export type Rig = {
  made: Sculpt;
  stage: number;
  /** How tall it stands. */
  h: number;
  group: Group;
  float: Group;
  body: Group;
  hips: Group;
  trunk: Group;
  head: Group;
  face: Face;
  tail: Group | null;
  /** Right, then left. They are there whether or not the body has the limb. */
  arms: Group[];
  feet: Group[];
  wings: Group[];
  pen: Group;
  padAt: Group;
  grip: Group;
  receiver: Group;
  handOff: Vector3;
  padFront: number;
  /**
   * Where something can hang. At rest each one's own frame is the creature's: one unit tall, on the floor,
   * facing +z. So a part is placed by where it is on the creature, and the anchor only says what it moves with.
   */
  anchors: Record<CreatureAnchor, Object3D>;
  /** Set once it is dressed, for one written as a document: how to tell its drawn parts what it is doing (`act.ts`). */
  acts?: Acts;
  /** It is drawn and has no body to see: it lies down and sits as a drawing does. */
  drawn?: boolean;
};

/** `i` is its stage, 1 (newly hatched) to 4 (soaring). */
export function buildRig(made: Sculpt, i: number, mats: Materials): Rig {
  const form = made.form;
  const h = form.sizes?.[i - 1] ?? HEIGHT[i]!;
  const group = new Group();
  const float = new Group();
  const body = new Group();
  body.scale.setScalar(h);
  float.add(body);
  group.add(float);
  const root = new Group();
  root.scale.setScalar(h);
  group.add(root);

  const hips = new Group();
  const trunk = new Group();
  hips.position.y = HIP;
  trunk.position.y = -HIP;
  hips.add(trunk);
  body.add(hips);
  trunk.add(shadowed(new Mesh(made.body, mats.clay)));
  // One that goes on all fours has a head that turns on its neck. The face and the collar go with the head.
  const neckAt = form.head?.pivot;
  const head = new Group();
  const skull = new Group();
  if (neckAt && made.head) {
    head.position.set(...neckAt);
    skull.position.set(-neckAt[0], -neckAt[1], -neckAt[2]);
    skull.add(shadowed(new Mesh(made.head, mats.clay)));
  }
  head.add(skull);
  trunk.add(head);
  const face = makeFace(made, mats);
  for (const node of face.nodes) skull.add(node);

  // A place inside a piece that turns about `at`, set so that its own frame is the creature's while it is at rest.
  const hang = (into: Object3D, at: readonly [number, number, number]): Object3D => {
    const o = new Object3D();
    o.position.set(-at[0], -at[1], -at[2]);
    into.add(o);
    return o;
  };

  let tail: Group | null = null;
  if (made.tail && form.tail) {
    tail = new Group();
    tail.position.set(...form.tail.pivot);
    tail.add(shadowed(new Mesh(made.tail, mats.clay)));
    trunk.add(tail);
  }

  // A collar in the egg's colour, fitted to the neck, with a pearl tag.
  const neck = form.neck;
  const side = neck === undefined ? null : meet(made.dist, [1, neck, -0.02], [-1, 0, 0]);
  const front = neck === undefined ? null : meet(made.dist, [0, neck, 1], [0, 0, -1]);
  const back = neck === undefined ? null : meet(made.dist, [0, neck, -1], [0, 0, 1]);
  if (neck !== undefined && side && front && back) {
    const collar = shadowed(new Mesh(GEO.band, mats.tint));
    collar.rotation.x = Math.PI / 2;
    collar.position.set(0, neck, (front[2] + back[2]) / 2);
    collar.scale.set(side[0] - 0.005, (front[2] - back[2]) / 2 - 0.005, 0.3);
    const tag = new Mesh(GEO.sphere, mats.shell);
    tag.position.set(0, neck - 0.035, front[2] + 0.03);
    tag.scale.setScalar(0.036);
    skull.add(collar, tag);
  }

  // Arms and feet turn about their own shoulders and hips. The left of each pair is the right, mirrored.
  const pair = (at: readonly [number, number, number], geometry: typeof made.arm, into: Group) => [1, -1].map((s) => {
    const pivot = new Group();
    pivot.position.set(at[0] * s, at[1], at[2]);
    if (geometry) {
      const m = shadowed(new Mesh(geometry, mats.clay));
      m.scale.x = s;
      pivot.add(m);
    }
    into.add(pivot);
    return pivot;
  });
  const arms = pair(form.arms.pivot, made.arm, trunk);
  const feet = pair(form.feet.pivot, made.foot, body);
  // A pen for the board, held in the left hand and pointing the way the arm does.
  const pen = new Group();
  const hold = new Vector3(-(form.arms.tip[0] - form.arms.pivot[0]), form.arms.tip[1] - form.arms.pivot[1], form.arms.tip[2] - form.arms.pivot[2]);
  pen.position.copy(hold);
  pen.quaternion.setFromUnitVectors(UP, hold.clone().normalize());
  const nib = new Mesh(GEO.sphere, mats.eye);
  nib.position.y = 0.17;
  nib.scale.setScalar(0.02);
  pen.add(shadowed(new Mesh(PEN, mats.tile("#f2489b"))), nib);
  pen.visible = false;
  arms[1]!.add(pen);

  // A game pad for the TV, held where the two hands are, a little in front of the body and turned up to the face.
  const padAt = new Group();
  const grip = new Group();
  grip.rotation.x = -0.55;
  grip.add(shadowed(new Mesh(PAD, mats.tile("#3d6bff"))));
  for (const [x, c] of [[-0.05, "#f2489b"], [0.05, "#14b8b0"]] as const) {
    const knob = new Mesh(KNOB, mats.tile(c));
    knob.position.set(x, 0.03, 0.012);
    grip.add(knob);
  }
  padAt.add(grip);
  padAt.visible = false;
  trunk.add(padAt);
  const handOff = new Vector3(0, form.arms.tip[1] - form.arms.pivot[1], form.arms.tip[2] - form.arms.pivot[2]);
  // A bird's wings sit far back on a round body: it holds the pad out in front of its chest.
  const padFront = form.gait === "waddle" ? 0.42 : form.arms.pivot[2] + 0.14;

  // A receiver for the phone booth, held to the right side of the head, its top cup at the ear and its foot
  // toward the mouth. It goes with the head; the right paw comes up to it.
  const receiver = new Group();
  receiver.position.set(form.eyes.x + form.eyes.r + 0.13, form.eyes.y - 0.04, 0.06);
  receiver.rotation.set(0.25, 0, 0.3);
  for (const [y, geo] of [[0, GRIP], [0.15, CUP], [-0.15, CUP]] as const) {
    const part = shadowed(new Mesh(geo, mats.tile("#3d6bff")));
    part.position.set(y ? -0.02 : 0, y, y < 0 ? 0.03 : 0);
    receiver.add(part);
  }
  receiver.visible = false;
  skull.add(receiver);

  const wings: Group[] = [];
  // Only a creature that includes wings in its own design gets them.
  const span = !form.wing.none && (form.wing.color || form.wing.tip || form.wing.size !== undefined)
    ? WINGSPAN[i]! * (form.wing.size ?? 1)
    : 0;
  if (span > 0) {
    const own = form.wing.color;
    const geometry = wing(own, form.wing.tip);
    for (const s of [1, -1]) {
      const pivot = new Group();
      pivot.position.set(form.wing.at[0] * s, form.wing.at[1], form.wing.at[2]);
      const w = shadowed(new Mesh(geometry, own ? mats.clay : mats.shell));
      w.scale.set(span * s, span, span);
      pivot.add(w);
      trunk.add(pivot);
      wings.push(pivot);
    }
  }

  const [ax, ay, az] = form.arms.pivot;
  const [fx, fy, fz] = form.feet.pivot;
  const anchors: Record<CreatureAnchor, Object3D> = {
    root,
    body: trunk,
    head: skull,
    armR: hang(arms[0]!, [ax, ay, az]),
    armL: hang(arms[1]!, [-ax, ay, az]),
    footR: hang(feet[0]!, [fx, fy, fz]),
    footL: hang(feet[1]!, [-fx, fy, fz]),
    tail: tail && form.tail ? hang(tail, form.tail.pivot) : hang(trunk, [0, 0, 0]),
  };
  return { made, stage: i, h, group, float, body, hips, trunk, head, face, tail, arms, feet, wings, pen, padAt, grip, receiver, handOff, padFront, anchors };
}
