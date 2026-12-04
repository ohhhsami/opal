// The built things of a scene as objects in the view: one maker for each kind (plan/36-own-worlds.md). Each returns
// what it drew, what of it can be pointed at in Build, how to free it, and what it does every frame if anything.
// Blocks are not here: they are drawn together, in blocks.ts.
import * as THREE from "three";
import type { Facing, Material, Screen, Shape, Spawn, Words, Zone } from "@egg/schema/own-world";
import { STYLE } from "../config.ts";
import type { Ctx, Figure, Services } from "../ctx.ts";
import { pillTexture, textureOf } from "../draw.ts";
import { freeMaterial, materialOf, tiledBox } from "./materials.ts";
import { BODY, WORDS_PLANE, bodyScale, bodySize, solidSize } from "./model.ts";
import { drawPage, pictureSize } from "./screen-texture.ts";

export type Made = {
  object: THREE.Object3D;
  /** What a pointer can land on in Build. */
  picks: THREE.Object3D[];
  facing: Facing;
  step?: (dt: number, t: number) => void;
  free(): void;
};
export type Look = { build: boolean; shared: ReadonlyMap<string, unknown> };

/** Frees everything under an object that was made here, and takes it out of the scene. */
export function discard(object: THREE.Object3D): void {
  object.traverse((node) => {
    const mesh = node as THREE.Mesh;
    mesh.geometry?.dispose();
    for (const material of mesh.material ? (Array.isArray(mesh.material) ? mesh.material : [mesh.material]) : []) freeMaterial(material);
  });
  object.parent?.remove(object);
}
const plainMade = (object: THREE.Object3D, picks: THREE.Object3D[] = [object], facing: Facing = "fixed"): Made => ({ object, picks, facing, free: () => discard(object) });
const bag = (v: unknown): Record<string, unknown> => (v !== null && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
/** Whether a thing shows: what a rule last said, else as it was written. */
export const shownNow = (id: string, hidden: boolean, shared: ReadonlyMap<string, unknown>): boolean => { const v = shared.get(`vis:${id}`); return typeof v === "boolean" ? v : !hidden; };
export const materialNow = (id: string, written: Material, shared: ReadonlyMap<string, unknown>): Material => ({ ...written, ...(bag(shared.get(`mat:${id}`)) as Partial<Material>) });
/** Something that takes a pointer and draws nothing. */
function unseen(geometry: THREE.BufferGeometry): THREE.Mesh {
  return new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ visible: false }));
}

export function makeShape(ctx: Ctx, s: Shape, look: Look): Made {
  const shown = shownNow(s.id, s.hidden, look.shared);
  if (!shown && !look.build) return plainMade(new THREE.Group(), []);
  const material = materialNow(s.id, s.material, look.shared);
  const [x, y, z] = s.size;
  const ghost = !shown;
  let mesh: THREE.Mesh;
  let simpler: (() => THREE.BufferGeometry) | undefined;
  if (s.shape === "box" || s.shape === "plane") {
    const size = solidSize(s);
    mesh = new THREE.Mesh(tiledBox(size), materialOf(material, { ghost }));
    mesh.scale.set(size.x, size.y, size.z);
  } else if (s.shape === "panel") {
    mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), materialOf(material, { ghost, both: true, repeat: [x / 5, y / 5] }));
    mesh.scale.set(x, y, 1);
  } else {
    const round = materialOf(material, { ghost, repeat: [(Math.PI * Math.max(x, z)) / 5, y / 5] });
    if (s.shape === "capsule") {
      const r = Math.max(0.05, Math.min(x, z) / 2), body = Math.max(0.001, y - 2 * r);
      mesh = new THREE.Mesh(new THREE.CapsuleGeometry(r, body, 8, 20), round);
      simpler = () => new THREE.CapsuleGeometry(r, body, 3, 8);
      mesh.scale.set(x / (2 * r), y / (2 * r + body), z / (2 * r));
    } else {
      const geometry = (sides: number, rings: number) => s.shape === "sphere"
        ? new THREE.SphereGeometry(0.5, sides, rings)
        : s.shape === "cone" ? new THREE.ConeGeometry(0.5, 1, sides) : new THREE.CylinderGeometry(0.5, 0.5, 1, sides);
      mesh = new THREE.Mesh(geometry(28, 18), round);
      simpler = () => geometry(10, 7);
      mesh.scale.set(x, y, z);
    }
  }
  mesh.position.set(...s.at);
  if (s.facing === "fixed") mesh.rotation.set(...s.turn);
  mesh.castShadow = !ghost && material.texture !== "glass";
  mesh.receiveShadow = s.shape !== "panel";
  const made = plainMade(mesh, [mesh], s.facing);
  if (!simpler) return made;
  const full = mesh.geometry, small = simpler;
  let coarse: THREE.BufferGeometry | undefined;
  return { ...made, step() {
    const distance = Math.max(x, y, z) * (mesh.geometry === full ? 18 : 16);
    if (mesh.position.distanceToSquared(ctx.camera.position) > distance ** 2) mesh.geometry = coarse ??= small();
    else mesh.geometry = full;
  }, free() {
    mesh.geometry = full;
    coarse?.dispose();
    made.free();
  } };
}

/** Words on a soft white pill, in their own colour. The picture is as wide as the words. */
export function wordsPicture(value: string, colour: string): { texture: THREE.CanvasTexture; aspect: number } {
  const pill = pillTexture(value.length > 64 ? `${value.slice(0, 63)}…` : value || " ", colour, { size: 96, ink: colour, most: 64 });
  return { texture: pill.texture, aspect: pill.width / pill.height };
}
function sticker(value: string, colour: string, height: number): THREE.Mesh {
  const { texture, aspect } = wordsPicture(value, colour);
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: texture, transparent: true, depthWrite: false, side: THREE.DoubleSide }));
  mesh.scale.set(height * aspect, height, 1);
  return mesh;
}

export function makeWords(w: Words, look: Look): Made {
  if (!shownNow(w.id, false, look.shared) && !look.build) return plainMade(new THREE.Group(), []);
  const said = look.shared.get(`text:${w.id}`);
  // The picture has air round the letters: the plane is that much taller than the line of words.
  const mesh = sticker(typeof said === "string" ? said : w.value, w.color, WORDS_PLANE.height * Math.max(0.2, w.size) * 1.5);
  mesh.position.set(...w.at);
  if (w.facing === "fixed") mesh.rotation.set(...w.turn);
  mesh.renderOrder = 2;
  return plainMade(mesh, [mesh], w.facing);
}

/** What a screen shows: its own state with whatever the rules have set laid over it. */
export const screenState = (s: Screen, shared: ReadonlyMap<string, unknown>): Record<string, unknown> => ({ ...s.state, ...bag(shared.get(`screen:${s.id}`)) });

export function makeScreen(ctx: Ctx, s: Screen, look: Look): Made {
  if (!shownNow(s.id, false, look.shared) && !look.build) return plainMade(new THREE.Group(), []);
  const depth = Math.max(0.05, s.size[2] * 0.1);
  const side = new THREE.MeshBasicMaterial({ color: STYLE.white });
  const front = new THREE.MeshBasicMaterial({ color: STYLE.white });
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(s.size[0], s.size[1], depth), [side, side, side, side, front, side]);
  mesh.position.set(...s.at);
  if (s.facing === "fixed") mesh.rotation.set(...s.turn);
  const lighting = ctx.displays.attach(mesh, s.size[0], s.size[1]);
  let gone = false;
  if (s.html.trim()) {
    const size = pictureSize(s.size[0], s.size[1]);
    void drawPage(s.html, screenState(s, look.shared), size.width, size.height).then((canvas) => {
      if (gone) return;
      front.map = textureOf(canvas);
      front.map.anisotropy = 4;
      front.needsUpdate = true;
    }).catch(() => undefined);
  }
  return { object: mesh, picks: [mesh], facing: s.facing, free: () => { gone = true; lighting.remove(); discard(mesh); } };
}

/** A zone is seen only by whoever builds: a pale dashed box, and all of it takes the pointer. */
export function makeZone(z: Zone, look: Look): Made {
  const group = new THREE.Group();
  group.position.set(...z.at);
  if (!look.build) return plainMade(group, []);
  const box = new THREE.BoxGeometry(...z.size);
  const lines = new THREE.LineSegments(new THREE.EdgesGeometry(box), new THREE.LineDashedMaterial({ color: STYLE.accents[0], dashSize: 0.6, gapSize: 0.4, transparent: true, opacity: 0.7, fog: false }));
  lines.computeLineDistances();
  const fillIn = new THREE.Mesh(box, new THREE.MeshBasicMaterial({ color: STYLE.accents[0], transparent: true, opacity: 0.06, depthWrite: false, side: THREE.DoubleSide, fog: false }));
  group.add(lines, fillIn);
  return plainMade(group, [fillIn]);
}

/**
 * A body to step into: the page's own figure, standing see-through in the body's colour with its label over it.
 * Once someone is in it the body is that person, drawn as people are, and nothing stands here.
 */
export function makeSpawn(ctx: Ctx, p: Spawn, look: Look): Made {
  const size = bodySize(p.scale), s = bodyScale(p.scale);
  const group = new THREE.Group();
  const feet = new THREE.Vector3(p.at[0], p.at[1] - size.y / 2, p.at[2]);
  const taken = look.shared.has(`seat:${p.id}`);
  const proxy = unseen(new THREE.BoxGeometry(size.x * 1.24, size.y, size.z * 1.24));
  proxy.position.set(...p.at);
  group.add(proxy);
  if (taken) return plainMade(group, []);

  const figures = (ctx.use as Partial<Services>).figures;
  // One of Egg's creatures stands in for the body: its sculpture is about 0.8 tall, and a body is 1.8 times its scale.
  const figure: Figure | null = figures ? figures.make(p.id, { scale: (BODY.height * s) / 0.8 }) : null;
  let stand: THREE.Mesh | null = null;
  if (figure) {
    group.add(figure.group);
  } else {
    stand = new THREE.Mesh(new THREE.CapsuleGeometry(size.x / 2, Math.max(0.01, size.y - size.x), 8, 16), new THREE.MeshStandardMaterial({ color: p.color, roughness: 0.9, transparent: true, opacity: 0.5 }));
    stand.position.set(...p.at);
    group.add(stand);
  }
  const label = sticker(p.label, p.color, 1.5 * (s / BODY.scale) + 0.6);
  label.position.set(p.at[0], p.at[1] + size.y / 2 + 3.2 * (s / BODY.scale) + 1, p.at[2]);
  label.renderOrder = 2;
  group.add(label);
  return {
    object: group, picks: [proxy], facing: "fixed",
    step(dt, t) {
      // A body faces the way it is turned: turn 0 looks along -z, and the figure's own front is +z.
      figure?.step(feet, dt, t, { face: p.turn + Math.PI, bob: 0, land: true });
      label.quaternion.copy(ctx.camera.quaternion);
    },
    free() {
      if (figure) { group.remove(figure.group); figure.dispose(); }
      discard(group);
    },
  };
}
