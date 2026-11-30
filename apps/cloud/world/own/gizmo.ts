// What Build draws round the picked thing and how a drag changes it (plan/36-own-worlds.md). The thing is framed by
// a box. Holding Q shows six cubes to move it along an axis; E the same six to size it; R three rings to turn it.
// Dragging the thing itself moves it over the ground (Q), sizes all of it (E) or turns it round upright (R).
// Every drag is worked out from where the thing started, never added up step by step.
import * as THREE from "three";
import type { Block, Shape, Spawn, Vec, Words } from "@egg/schema/own-world";
import { STYLE, clamp, normalizeAngle } from "../config.ts";
import type { Ctx } from "../ctx.ts";
import { touched } from "./edit.ts";
import { bodySize, boxOf, canSize, canTurn, copyOf, find, frameOf, round4, sizesByAxis, type Entity, type Kind, type Placed, type Ref } from "./model.ts";
import { rayAt } from "./scene.ts";
import { LIMIT, gridAcross, gridUp, inside, leastSize, snap, stepOf, taken } from "./snap.ts";
import { store } from "./store.ts";
import { discard } from "./things.ts";

export type Mode = "move" | "size" | "turn" | "remove" | null;
export type Axis = "x" | "y" | "z";
const AXES: Axis[] = ["x", "y", "z"];
const INDEX: Record<Axis, 0 | 1 | 2> = { x: 0, y: 1, z: 2 };
const COLOUR: Record<Axis, string> = { x: STYLE.accents[0], y: STYLE.accents[3], z: STYLE.accents[1] };
const UNIT: Record<Axis, THREE.Vector3> = { x: new THREE.Vector3(1, 0, 0), y: new THREE.Vector3(0, 1, 0), z: new THREE.Vector3(0, 0, 1) };
const PAD = 0.18;
type Handle = { axis: Axis; dir: 1 | -1; mesh: THREE.Object3D };
type Drag = {
  type: "move-axis" | "move-ground" | "size-axis" | "size-all" | "turn";
  ref: Ref; kind: Kind; start: Entity; axis: Axis; dir: 1 | -1;
  /** The axis in the world, the plane the pointer is followed on, and where on it the drag began. */
  along: THREE.Vector3; plane: THREE.Plane; from: THREE.Vector3;
  pivot: THREE.Vector3; turnWas: THREE.Quaternion; x: number; y: number; moved: boolean;
};

export function createGizmo(ctx: Ctx) {
  const group = new THREE.Group();
  ctx.layers.effects.add(group);
  let handles: Handle[] = [];
  let drawn = "";
  let drag: Drag | null = null;
  const hitRay = new THREE.Raycaster(), point = new THREE.Vector3(), turn = new THREE.Quaternion(), euler = new THREE.Euler();

  const entity = (): { ref: Ref; e: Entity } | null => {
    const e = store.scene && store.picked ? find(store.scene, store.picked) : null;
    return e && store.picked ? { ref: store.picked, e } : null;
  };

  /** Draws the frame and the handles for what is picked, when anything about them changed. */
  function draw(mode: Mode, lock: Axis | null): void {
    const now = store.mode === "build" ? entity() : null;
    const frame = now ? frameOf(now.ref.kind, now.e) : null;
    const key = now && frame ? `${JSON.stringify(frame)}|${now.ref.kind}|${mode}|${lock}` : "";
    if (key === drawn) return;
    drawn = key;
    for (const child of [...group.children]) discard(child);
    handles = [];
    if (!now || !frame) return;
    const { size } = frame;
    group.position.set(frame.at.x, frame.at.y, frame.at.z);
    group.rotation.set(frame.turn.x, frame.turn.y, frame.turn.z);
    const edge = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(size.x + PAD * 2, size.y + PAD * 2, size.z + PAD * 2)), new THREE.LineBasicMaterial({ color: mode === "remove" ? STYLE.accents[0] : STYLE.accents[1], transparent: true, opacity: 0.9, depthTest: false, fog: false }));
    edge.renderOrder = 20;
    group.add(edge);
    const most = Math.max(size.x, size.y, size.z);
    const kind = now.ref.kind;
    if (mode === "move" || (mode === "size" && sizesByAxis(kind))) {
      const cube = clamp(most * 0.12, 0.6, 2.4);
      for (const axis of AXES) for (const dir of [1, -1] as const) {
        const dim = lock !== null && lock !== axis;
        const mesh = new THREE.Mesh(new THREE.BoxGeometry(cube, cube, cube), new THREE.MeshBasicMaterial({ color: COLOUR[axis], transparent: true, opacity: dim ? 0.3 : 0.95, depthTest: false, fog: false }));
        mesh.position.copy(UNIT[axis]).multiplyScalar(dir * (size[axis] / 2 + PAD + Math.max(0.24, cube * 0.58)));
        mesh.renderOrder = 21;
        // What the pointer may land on is three times the cube.
        const reach = new THREE.Mesh(new THREE.BoxGeometry(cube * 3, cube * 3, cube * 3), new THREE.MeshBasicMaterial({ visible: false }));
        mesh.add(reach);
        group.add(mesh);
        handles.push({ axis, dir, mesh: reach });
      }
    } else if (mode === "turn" && canTurn(kind)) {
      const radius = most * 0.62 + 0.8;
      for (const axis of kind === "spawn" ? (["y"] as Axis[]) : AXES) {
        const dim = lock !== null && lock !== axis;
        const lay = (ring: THREE.Mesh): THREE.Mesh => { if (axis === "x") ring.rotation.y = Math.PI / 2; else if (axis === "y") ring.rotation.x = Math.PI / 2; return ring; };
        const ring = lay(new THREE.Mesh(new THREE.TorusGeometry(radius, clamp(most * 0.012, 0.07, 0.22), 8, 64), new THREE.MeshBasicMaterial({ color: COLOUR[axis], transparent: true, opacity: dim ? 0.3 : 0.95, depthTest: false, fog: false })));
        ring.renderOrder = 21;
        const reach = lay(new THREE.Mesh(new THREE.TorusGeometry(radius, clamp(most * 0.06, 0.5, 1.4), 6, 40), new THREE.MeshBasicMaterial({ visible: false })));
        group.add(ring, reach);
        handles.push({ axis, dir: 1, mesh: reach });
      }
    }
  }

  /** The handle under a point of the window. */
  function handleAt(clientX: number, clientY: number): Handle | null {
    const ray = rayAt(clientX, clientY);
    if (!ray || handles.length === 0) return null;
    group.updateMatrixWorld(true);
    hitRay.ray.copy(ray);
    const hit = hitRay.intersectObjects(handles.map((h) => h.mesh), false)[0];
    return hit ? handles.find((h) => h.mesh === hit.object) ?? null : null;
  }

  const onPlane = (clientX: number, clientY: number, plane: THREE.Plane): THREE.Vector3 | null => rayAt(clientX, clientY)?.intersectPlane(plane, point)?.clone() ?? null;

  /** Starts a drag if this press is on something this mode drags. `over` is the built thing under the pointer. */
  function begin(e: PointerEvent, mode: Mode, lock: Axis | null, over: Ref | null): boolean {
    const now = entity();
    if (!now || (mode !== "move" && mode !== "size" && mode !== "turn")) return false;
    const frame = frameOf(now.ref.kind, now.e);
    if (!frame) return false;
    const kind = now.ref.kind;
    const handle = lock ? { axis: lock, dir: 1 as const } : handleAt(e.clientX, e.clientY);
    const onIt = over?.id === now.ref.id;
    let type: Drag["type"];
    if (mode === "move") type = handle ? "move-axis" : "move-ground";
    else if (mode === "size") { if (!canSize(kind)) return false; type = handle && sizesByAxis(kind) ? "size-axis" : "size-all"; }
    else { if (!canTurn(kind)) return false; type = "turn"; }
    if (!handle && !onIt) return false;
    const axis: Axis = handle?.axis ?? "y";
    if (type === "turn" && kind === "spawn" && axis !== "y") return false;

    const pivot = new THREE.Vector3(frame.at.x, frame.at.y, frame.at.z);
    const turnWas = new THREE.Quaternion().setFromEuler(new THREE.Euler(frame.turn.x, frame.turn.y, frame.turn.z));
    const along = UNIT[axis].clone().applyQuaternion(turnWas).normalize();
    const look = ctx.camera.getWorldDirection(new THREE.Vector3());
    let normal: THREE.Vector3;
    if (type === "move-ground") normal = new THREE.Vector3(0, 1, 0);
    else {
      // The plane that holds the axis and faces the view as squarely as it can.
      normal = new THREE.Vector3().crossVectors(along, new THREE.Vector3().crossVectors(look, along));
      if (normal.lengthSq() < 0.0001) normal.crossVectors(along, ctx.camera.up);
      normal.normalize();
    }
    const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(normal, pivot);
    const from = onPlane(e.clientX, e.clientY, plane);
    if (!from && (type === "move-axis" || type === "move-ground" || type === "size-axis")) return false;
    drag = { type, ref: now.ref, kind, start: copyOf(now.e), axis, dir: handle?.dir ?? 1, along, plane, from: from ?? pivot.clone(), pivot, turnWas, x: e.clientX, y: e.clientY, moved: false };
    return true;
  }

  function move(e: PointerEvent): void {
    const scene = store.scene, world = store.world;
    const now = entity();
    if (!drag || !scene || !world || !now || now.ref.id !== drag.ref.id) return;
    const box = boxOf(world);
    const d = drag;
    const kind = d.kind, step = stepOf(kind);
    const start = d.start as Placed, thing = now.e as Placed;
    const i = INDEX[d.axis];

    if (d.type === "move-axis" || d.type === "move-ground") {
      const at = onPlane(e.clientX, e.clientY, d.plane);
      if (!at) return;
      const by = at.sub(d.from);
      let next: Vec;
      if (d.type === "move-axis") {
        const amount = by.dot(d.along);
        if (Math.abs(amount) > 0.02) d.moved = true;
        next = [start.at[0] + d.along.x * amount, start.at[1] + d.along.y * amount, start.at[2] + d.along.z * amount];
      } else {
        if (by.lengthSq() > 0.0004) d.moved = true;
        next = [start.at[0] + by.x, start.at[1], start.at[2] + by.z];
      }
      if (kind === "block") {
        const b = start as Block;
        // Only the way it was dragged is put on the grid: a block is not pulled off a line it was written on.
        const on: Vec = [d.type === "move-axis" && d.axis !== "x" ? b.at[0] : gridAcross(next[0], b.size[0], box.minX, box.maxX), d.type === "move-axis" && d.axis === "y" ? gridUp(next[1], b.size[1], box.maxY) : b.at[1], d.type === "move-axis" && d.axis !== "z" ? b.at[2] : gridAcross(next[2], b.size[2], box.minZ, box.maxZ)];
        if (taken(on, b.size, scene.blocks, b.id)) return;
        thing.at = on;
      } else {
        const frame = frameOf(kind, start)!;
        thing.at = inside([snap(next[0], step), snap(next[1], step), snap(next[2], step)], frame.size, box);
      }
    } else if (d.type === "size-axis") {
      const at = onPlane(e.clientX, e.clientY, d.plane);
      if (!at) return;
      const amount = at.sub(d.from).dot(d.along);
      if (Math.abs(amount) > 0.02) d.moved = true;
      const sized = thing as Block | Shape, was = d.start as Block | Shape;
      const flat = kind === "shape" && (was as Shape).shape === "panel";
      const size: Vec = [was.size[0], was.size[1], was.size[2]];
      size[i] = clamp(snap(was.size[i]! + amount * d.dir, step), leastSize(kind, i, flat), LIMIT.most);
      sized.size = size;
      // The face across from the one dragged stays where it is.
      const grew = (frameOf(kind, sized)!.size[d.axis] - frameOf(kind, was)!.size[d.axis]) * d.dir * 0.5;
      sized.at = [round4(was.at[0] + d.along.x * grew), round4(was.at[1] + d.along.y * grew), round4(was.at[2] + d.along.z * grew)];
    } else if (d.type === "size-all") {
      const pixels = e.clientX - d.x - (e.clientY - d.y);
      if (Math.abs(pixels) > 2) d.moved = true;
      const factor = clamp(1 + pixels * 0.01, 0.2, 24);
      if (kind === "text") (thing as Words).size = clamp(snap((d.start as Words).size * factor, 0.1), LIMIT.wordsLeast, LIMIT.wordsMost);
      else if (kind === "spawn") {
        const was = d.start as Spawn, body = thing as Spawn;
        body.scale = clamp(snap(was.scale * factor, 0.25), LIMIT.bodyLeast, LIMIT.bodyMost);
        // Its feet stay where they stood.
        body.at = [was.at[0], round4(was.at[1] + (bodySize(body.scale).y - bodySize(was.scale).y) / 2), was.at[2]];
      } else {
        const was = d.start as Block | Shape;
        const flat = kind === "shape" && (was as Shape).shape === "panel";
        (thing as Block | Shape).size = [0, 1, 2].map((a) => clamp(snap(was.size[a]! * factor, step), leastSize(kind, a as 0 | 1 | 2, flat), LIMIT.most)) as Vec;
      }
    } else {
      // Turning: how far round the thing's middle the pointer has gone, as the view sees it.
      const centre = d.pivot.clone().project(ctx.camera);
      const bounds = ctx.canvas.getBoundingClientRect();
      const cx = bounds.left + ((centre.x + 1) / 2) * bounds.width, cy = bounds.top + ((1 - centre.y) / 2) * bounds.height;
      let angle = normalizeAngle(Math.atan2(e.clientY - cy, e.clientX - cx) - Math.atan2(d.y - cy, d.x - cx));
      // On the screen y runs down: seen from the axis's own end, that is a turn the other way.
      if (d.along.dot(ctx.camera.position.clone().sub(d.pivot)) > 0) angle = -angle;
      if (e.shiftKey) angle = Math.round(angle / (Math.PI / 12)) * (Math.PI / 12);
      if (Math.abs(angle) > 0.01) d.moved = true;
      if (kind === "spawn") (thing as Spawn).turn = round4(normalizeAngle((d.start as Spawn).turn + angle));
      else {
        euler.setFromQuaternion(turn.copy(d.turnWas).multiply(new THREE.Quaternion().setFromAxisAngle(UNIT[d.axis], angle)), "XYZ");
        (thing as Shape).turn = [round4(euler.x), round4(euler.y), round4(euler.z)];
        if ((thing as Shape).facing !== "fixed") (thing as Shape).facing = "fixed";
      }
    }
    touched();
  }

  return {
    draw, begin, move, handleAt,
    dragging: (): boolean => drag !== null,
    /** Ends the drag. True when it changed the thing. */
    end(): boolean {
      const moved = drag?.moved ?? false;
      drag = null;
      return moved;
    },
  };
}
