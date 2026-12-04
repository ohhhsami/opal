// Everything built in a scene, as it stands in the view now (plan/36-own-worlds.md). `sync` makes what is new or
// changed and frees what is gone, thing by thing; `frame` turns what faces the view, moves what a rule set moving
// and steps the bodies and effects; `pickAt` says what is under the pointer, for Build.
import * as THREE from "three";
import type { OwnScene, Screen, Shape, Spawn, Words, Zone } from "@egg/schema/own-world";
import type { Ctx } from "../ctx.ts";
import { createBlocks } from "./blocks.ts";
import { createEffects, type Anchor } from "./effects.ts";
import { frameOf, listOf, type Entity, type Kind, type Ref, type V3 } from "./model.ts";
import { moveOf, offsetOf } from "./motion.ts";
import { makeScreen, makeShape, makeSpawn, makeWords, makeZone, type Look, type Made } from "./things.ts";

/** What a pointer is on: a thing, or the floor when `ref` is null. `normal` is the way the face under it looks. */
export type Hit = { ref: Ref | null; point: THREE.Vector3; normal: THREE.Vector3 };
type One = { kind: Kind; sig: string; made: Made; home: THREE.Vector3; at: THREE.Vector3; size: V3 };
const EACH: Kind[] = ["shape", "screen", "text", "spawn", "zone"];
const OVER = ["mat", "vis", "text", "screen", "seat"];

export function createDrawn(ctx: Ctx) {
  const root = new THREE.Group();
  ctx.layers.things.add(root);
  const blocks = createBlocks(root);
  const made = new Map<string, One>();
  const pickRefs = new Map<THREE.Object3D, Ref>();
  /** Where each moving thing is from where it was written, this frame. */
  const offsets = new Map<string, V3>();
  const ray = new THREE.Raycaster(), pointer = new THREE.Vector2(), floor = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), spot = new THREE.Vector3();

  const anchorOf = (id: string): Anchor | null => {
    const one = made.get(id);
    const off = offsets.get(id);
    if (one) return { at: spot.copy(one.at).add(one.made.object.position).sub(one.home), size: one.size };
    const block = blocks.spot(id);
    return block ? { at: spot.set(block.at[0] + (off?.x ?? 0), block.at[1] + (off?.y ?? 0), block.at[2] + (off?.z ?? 0)), size: { x: block.size[0], y: block.size[1], z: block.size[2] } } : null;
  };
  const effects = createEffects(ctx.layers.effects, anchorOf);

  const make = (kind: Kind, e: Entity, look: Look): Made =>
    kind === "shape" ? makeShape(ctx, e as Shape, look) : kind === "screen" ? makeScreen(ctx, e as Screen, look) : kind === "text" ? makeWords(e as Words, look) : kind === "spawn" ? makeSpawn(ctx, e as Spawn, look) : makeZone(e as Zone, look);

  function sync(scene: OwnScene, look: Look): void {
    blocks.sync(scene.blocks, look);
    const seen = new Set<string>();
    for (const kind of EACH) for (const e of listOf(scene, kind)) {
      seen.add(e.id);
      const sig = `${look.build}|${JSON.stringify(e)}|${OVER.map((k) => JSON.stringify(look.shared.get(`${k}:${e.id}`) ?? null)).join("|")}`;
      const was = made.get(e.id);
      if (was && was.sig === sig && was.kind === kind) continue;
      was?.made.free();
      const fresh = make(kind, e, look);
      root.add(fresh.object);
      const frame = frameOf(kind, e)!;
      made.set(e.id, { kind, sig, made: fresh, home: fresh.object.position.clone(), at: new THREE.Vector3(frame.at.x, frame.at.y, frame.at.z), size: frame.size });
    }
    for (const [id, one] of made) if (!seen.has(id)) { one.made.free(); made.delete(id); }
    pickRefs.clear();
    for (const [id, one] of made) for (const pick of one.made.picks) pickRefs.set(pick, { kind: one.kind, id });
    effects.sync(scene.effects, look);
  }

  function frame(dt: number, t: number, now: number, shared: ReadonlyMap<string, unknown>): void {
    const cam = ctx.camera.position;
    const before = [...offsets.keys()];
    offsets.clear();
    for (const [key, value] of shared) {
      if (!key.startsWith("move:")) continue;
      const move = moveOf(value);
      if (move) offsets.set(key.slice(5), offsetOf(move, now));
    }
    for (const id of new Set([...before, ...offsets.keys()])) {
      const off = offsets.get(id) ?? null;
      const one = made.get(id);
      if (one) one.made.object.position.set(one.home.x + (off?.x ?? 0), one.home.y + (off?.y ?? 0), one.home.z + (off?.z ?? 0));
      else blocks.move(id, off);
    }
    for (const one of made.values()) {
      const o = one.made.object;
      if (one.made.facing === "billboard") o.quaternion.copy(ctx.camera.quaternion);
      else if (one.made.facing === "upright" && (Math.abs(cam.x - o.position.x) > 0.0001 || Math.abs(cam.z - o.position.z) > 0.0001)) o.rotation.set(0, Math.atan2(cam.x - o.position.x, cam.z - o.position.z), 0);
      one.made.step?.(dt, t);
    }
    effects.frame(dt, t);
  }

  /** A ray from the view through a point of the window. */
  function rayAt(clientX: number, clientY: number): THREE.Ray | null {
    const bounds = ctx.canvas.getBoundingClientRect();
    if (!bounds.width || !bounds.height) return null;
    pointer.set(((clientX - bounds.left) / bounds.width) * 2 - 1, -((clientY - bounds.top) / bounds.height) * 2 + 1);
    ray.setFromCamera(pointer, ctx.camera);
    return ray.ray;
  }

  function pickAt(clientX: number, clientY: number): Hit | null {
    if (!rayAt(clientX, clientY)) return null;
    root.updateMatrixWorld();
    const hit = ray.intersectObjects([...blocks.picks(), ...pickRefs.keys()], false)[0];
    if (hit) {
      const ref = pickRefs.get(hit.object) ?? (() => { const id = blocks.idAt(hit.object, hit.instanceId); return id ? ({ kind: "block", id } as Ref) : null; })();
      const normal = hit.face ? hit.face.normal.clone().transformDirection(hit.object.matrixWorld) : new THREE.Vector3(0, 1, 0);
      if (ref) return { ref, point: hit.point.clone(), normal };
    }
    const ground = ray.ray.intersectPlane(floor, new THREE.Vector3());
    return ground ? { ref: null, point: ground, normal: new THREE.Vector3(0, 1, 0) } : null;
  }

  return {
    sync, frame, pickAt, rayAt, anchorOf,
    clear(): void {
      for (const one of made.values()) one.made.free();
      made.clear();
      pickRefs.clear();
      blocks.free();
      effects.free();
    },
  };
}
export type Drawn = ReturnType<typeof createDrawn>;
