// A creature as a file (plan/37-creatures.md): its document as text, and a model file any 3D program reads,
// with each of its moves in it as a clip. No framework. The model is the felt creature in plain colours: what
// only Egg's own shaders draw (the outline, the pearl) is not in a file.
import { CREATURE_FILE, CREATURE_MOVES, CREATURE_ONCE } from "@egg/schema/creature";
import type { CreatureDoc, CreatureMove, CreatureRef } from "@egg/schema/creature";
import { AnimationClip, Color, InterpolateDiscrete, MeshBasicMaterial, MeshStandardMaterial, QuaternionKeyframeTrack, Scene, VectorKeyframeTrack } from "three/webgpu";
import type { Object3D } from "three/webgpu";
import type { Look } from "./scene/objects/looks/look.ts";
import { makeMaterials } from "./scene/objects/materials.ts";
import type { Materials } from "./scene/objects/materials.ts";
import { makeCreature } from "./scene/objects/pets/creature.ts";
import type { Made } from "./scene/objects/pets/creature.ts";
import { MOVE_SECONDS } from "./scene/objects/pets/moves.ts";
import type { Mood } from "./scene/objects/pets/pet.ts";

/** A document as the text of its file. */
export const creatureText = (doc: CreatureDoc): string => `${JSON.stringify(doc, null, 2)}\n`;
/** A name a file can have, from a creature's own. */
export const fileName = (name: string, ext: string = CREATURE_FILE.ext): string => `${name.trim().replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "").toLowerCase() || "creature"}${ext}`;

/** Hands the person a file to keep. */
export function saveFile(name: string, data: string | ArrayBuffer | Blob, type = "application/octet-stream"): void {
  const url = URL.createObjectURL(data instanceof Blob ? data : new Blob([data], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

const AWAKE: Mood = { busy: false, hover: false, still: false };

/** The materials a file can hold: the creature's own colours on plain, soft surfaces. */
function plain(accent: string): Look {
  const soft = (colour: string, roughness = 0.85) => new MeshStandardMaterial({ color: new Color(colour), roughness, metalness: 0 });
  const tiles = new Map<string, MeshStandardMaterial>();
  const made = {
    clay: new MeshStandardMaterial({ vertexColors: true, roughness: 0.85, metalness: 0 }),
    eye: soft("#2a1b3d", 0.15),
    glint: new MeshBasicMaterial({ color: new Color("#ffffff") }),
    mouth: soft("#f0507a", 0.5),
    shell: soft("#fffaf4", 0.3),
    tint: soft(accent, 0.35),
    tile: (c: string) => tiles.get(c) ?? (tiles.set(c, soft(c, 0.35)), tiles.get(c)!),
  };
  return { materials: (base) => ({ ...base, ...made }) as unknown as Materials, dress: () => {} };
}

/** Gives every piece a name of its own, the moving ones by what they are. */
function named(c: Made): Object3D[] {
  const known = new Map<Object3D, string>();
  const piece = (o: Object3D | null | undefined, name: string) => o && !known.has(o) && known.set(o, name);
  piece(c.anchors.body, "body");
  piece(c.anchors.body.parent, "hips");
  piece(c.anchors.head.parent, "head");
  for (const side of ["armR", "armL", "footR", "footL"] as const) piece(c.anchors[side].parent, side);
  if (c.anchors.tail.parent !== c.anchors.body) piece(c.anchors.tail.parent, "tail");
  const all: Object3D[] = [];
  c.group.traverse((o) => {
    o.name = known.get(o) ?? `part${all.length}`;
    all.push(o);
  });
  c.group.name = "creature";
  return all;
}

type Pose = { p: number[]; q: number[]; s: number[] };
/** Where a piece is this moment. One that is hidden is said as having no size, which is what a file can hold. */
const poseOf = (o: Object3D): Pose => ({ p: o.position.toArray(), q: o.quaternion.toArray(), s: o.visible ? o.scale.toArray() : [0, 0, 0] });
const differs = (a: number[], b: number[]): boolean => a.some((v, i) => Math.abs(v - b[i]!) > 1e-5);

/**
 * `stage` is how grown it is (4 when left out). `moves` are the clips to put in (all of them when left out).
 * `fps` is how many moments of each second are kept. `accent` is the colour of a collar.
 */
export type GlbOpts = { stage?: number; moves?: readonly CreatureMove[]; fps?: number; accent?: string };

/**
 * A creature as a GLB: its pieces as they are sculpted, with their colours, and one clip for each move, named
 * as the move is. A move that goes on is given a few seconds of itself; one done once is given all of it.
 */
export async function creatureGlb(what: CreatureRef | CreatureDoc, opts: GlbOpts = {}): Promise<ArrayBuffer> {
  const { GLTFExporter } = await import("three/examples/jsm/exporters/GLTFExporter.js");
  const fps = opts.fps ?? 24;
  const mats = makeMaterials();
  const c = makeCreature(what, opts.stage ?? 4, mats, { look: plain(opts.accent ?? "#f2b84b") });
  const nodes = named(c);
  // At rest: how the file shows it before any clip is played. What is never seen in any clip is left out of the file.
  c.play("stand");
  c.tick(0, { ...AWAKE, still: true });
  const rest = nodes.map(poseOf);
  const seen = nodes.map((o) => o.visible);
  const takes: { move: CreatureMove; times: Float32Array; kept: Pose[][] }[] = [];
  let t = 1;
  for (const move of opts.moves ?? CREATURE_MOVES) {
    // Back to standing between moves, then into this one before any of it is kept.
    c.play("stand");
    for (let k = 0; k < fps; k++) c.tick((t += 1 / fps), AWAKE);
    const once = CREATURE_ONCE.includes(move);
    c.play(move, once);
    const lead = once ? 0 : Math.round(fps * 0.7);
    for (let k = 0; k < lead; k++) c.tick((t += 1 / fps), AWAKE);
    const frames = Math.round(fps * (once ? MOVE_SECONDS[move]! + 0.5 : move === "stand" || move === "sit" || move === "sleep" ? 4 : 3.2));
    const times = new Float32Array(frames);
    const kept: Pose[][] = nodes.map(() => []);
    for (let f = 0; f < frames; f++) {
      c.tick((t += 1 / fps), AWAKE);
      times[f] = f / fps;
      nodes.forEach((o, i) => {
        kept[i]!.push(poseOf(o));
        if (o.visible) seen[i] = true;
      });
    }
    takes.push({ move, times, kept });
  }
  // Put back at rest, with what no clip ever shows taken out and what only some show shrunk away until then.
  nodes.forEach((o, i) => {
    if (i > 0 && !seen[i]) return void o.removeFromParent();
    o.position.fromArray(rest[i]!.p);
    o.quaternion.fromArray(rest[i]!.q);
    o.scale.fromArray(rest[i]!.s);
    o.visible = true;
  });
  const left = new Set<Object3D>();
  c.group.traverse((o) => void left.add(o));
  const clips = takes.map(({ move, times, kept }) => new AnimationClip(move, times.length / fps, nodes.flatMap((o, i) => {
    if (!left.has(o)) return [];
    const poses = kept[i]!;
    const moved = (key: keyof Pose): boolean => poses.some((p) => differs(p[key], rest[i]![key]));
    // One that comes and goes does so at once, not by growing: a file has no other way to say "hidden".
    const blinks = poses.some((p) => p.s[0] === 0 && p.s[1] === 0) || rest[i]!.s.every((v) => v === 0);
    return [
      moved("p") ? new VectorKeyframeTrack(`${o.name}.position`, times, poses.flatMap((p) => p.p)) : null,
      moved("q") ? new QuaternionKeyframeTrack(`${o.name}.quaternion`, times, poses.flatMap((p) => p.q)) : null,
      moved("s") ? new VectorKeyframeTrack(`${o.name}.scale`, times, poses.flatMap((p) => p.s), blinks ? InterpolateDiscrete : undefined) : null,
    ].filter((track) => track !== null);
  })));
  const scene = new Scene();
  scene.name = typeof what === "string" ? what : what.name || "creature";
  scene.add(c.group);
  const out = await new GLTFExporter().parseAsync(scene, { binary: true, animations: clips, onlyVisible: false });
  mats.dispose();
  return out as ArrayBuffer;
}
