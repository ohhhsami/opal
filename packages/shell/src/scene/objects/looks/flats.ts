// Hanging a creature's flat parts on it (plan/38-figure-look.md): each from its anchor, lying as it says, with the
// figure's line round it. A part goes wherever its anchor goes; what it does by itself is in `motion.ts`.
import { Group, Mesh, Quaternion, Vector3 } from "three/webgpu";
import type { BufferGeometry, Color, Object3D } from "three/webgpu";
import type { CreatureLook, FlatPart } from "@egg/schema";
import { cardOf } from "./card.ts";
import { cardMaterial } from "./fill.ts";
import { lineRound } from "./line.ts";
import type { Dressed } from "./look.ts";
import type { FlatMotion } from "./motion.ts";

/** How far behind the one before each copy in a trail drifts, as a part of a whole swing. */
const LAG = 0.9;

const cards = new Map<string, BufferGeometry>();
const KEPT = 512;

/** How a part lies on its anchor: across the creature, along its side, or level. One that faces the viewer is not turned at all. */
function lying(part: FlatPart): Quaternion {
  const q = new Quaternion();
  if (part.facing === "side") q.setFromAxisAngle(new Vector3(0, 1, 0), Math.PI / 2);
  if (part.facing === "up") q.setFromAxisAngle(new Vector3(1, 0, 0), -Math.PI / 2);
  if (part.facing === "viewer" || part.facing === "upright") return q;
  const about = (x: number, y: number, z: number, degrees: number) => q.multiply(new Quaternion().setFromAxisAngle(new Vector3(x, y, z), (degrees * Math.PI) / 180));
  about(1, 0, 0, part.tilt[0]);
  about(0, 1, 0, part.tilt[1]);
  about(0, 0, 1, part.turn);
  return q;
}

/** How deep one cube of a picture in cubes is. */
function stepOf(part: FlatPart): number {
  const layers = part.layers ?? [];
  const rows = Math.max(1, ...layers.map((l) => l.length));
  const cols = Math.max(1, ...layers.flatMap((l) => l.map((r) => r.length)));
  return Math.min(part.size[0] / cols, part.size[1] / rows);
}

/** Hangs every flat part of the look on the creature. */
export function hang(creature: Dressed, look: CreatureLook, line: Color): void {
  look.flats.forEach((part) => {
    const anchor: Object3D = creature.anchors[part.at as keyof Dressed["anchors"]] ?? creature.anchors.body ?? creature.anchors.root ?? creature.group;
    const holder = new Group();
    holder.name = "flat";
    holder.position.set(...part.pos);
    holder.quaternion.copy(lying(part));
    // A trail's steps and a drift are said in the creature's own directions; the part needs them in its own.
    const own = holder.quaternion.clone().invert();
    const step = new Vector3(...(part.trail?.step ?? [0, 0, 0])).applyQuaternion(own);
    const key = JSON.stringify([part, step.toArray().map((v) => Math.round(v * 1e4))]);
    let card = cards.get(key);
    if (!card) {
      card = cardOf(part, step);
      // The same part on another figure is the same card: nobody letting go of a figure may free it.
      card.userData.shared = true;
      cards.set(key, card);
      // Kept for the figures that are about, not for ever.
      if (cards.size > KEPT) cards.delete(cards.keys().next().value!);
    }
    const viewer = part.facing === "viewer";
    const motion: FlatMotion = {
      flatSpin: part.spin * Math.PI * 2,
      flatTurn: viewer || part.facing === "upright" ? (part.turn * Math.PI) / 180 : 0,
      flatSway: new Vector3(...part.sway).applyQuaternion(own),
      flatRate: part.rate,
      flatLag: LAG,
      flatViewer: viewer ? 1 : 0,
      flatUpright: part.facing === "upright" ? 1 : 0,
      flatTumble: new Vector3(...(part.tumble ?? [0, 0, 0])),
      flatFrames: part.shape === "scribble" ? (part.boil ?? 1) : part.shape === "pixels" || part.shape === "text" ? 1 + (part.frames?.length ?? 0) : 1,
      flatFps: part.fps ?? 0,
      flatAct: new Vector3(),
      flatFoot: new Vector3(),
    };
    // Text printed on the front of a solid (such as its face) keeps its ink.
    const strokes = part.shape === "scribble" || (part.shape === "text" && (look.bare || part.facing === "viewer" || part.facing === "upright"));
    const mesh = new Mesh(card, cardMaterial(strokes));
    mesh.name = "flat-card";
    mesh.castShadow = true;
    Object.assign(mesh.userData, motion);
    if (part.line) lineRound(mesh, creature.group, line, look.line.weight, motion, undefined, part.shape === "voxels" ? stepOf(part) * 1.2 : 0);
    holder.add(mesh);
    anchor.add(holder);
  });
}
