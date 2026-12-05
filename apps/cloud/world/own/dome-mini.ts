// What is inside a dome (plan/36-own-worlds.md): the world's visible scene made small. Its blocks are little boxes in
// their colours, its shapes their own shapes, its screens bright panels, and each person inside is a dot that moves
// as they do. Plain unlit shapes: the light on them is painted into their corners, so no lamp is needed.
import * as THREE from "three";
import { BLOCK, type MiniMotion, type OwnMini, type Vec } from "@egg/schema/own-world";

import { along } from "@egg/schema/platform-motion";

const DOT = "#ff4fa8";
const SCREEN = "#a9e7ff";
/** How quickly a dot goes to where its person was last said to be. */
const DOT_EASE = 6;
/** A person stands this high in their world: their dot is at their middle. */
const PERSON = 9;

/** Soft light from above, painted on: the top of a thing is its own colour, its sides a little deeper. */
function shaded<T extends THREE.BufferGeometry>(geometry: T): T {
  const normal = geometry.getAttribute("normal");
  const colours = new Float32Array(normal.count * 3);
  for (let i = 0; i < normal.count; i += 1) {
    const light = 0.84 + 0.16 * Math.max(0, normal.getY(i)) - 0.1 * Math.abs(normal.getX(i)) - 0.14 * Math.max(0, -normal.getY(i));
    colours.set([light, light, light], i * 3);
  }
  geometry.setAttribute("color", new THREE.BufferAttribute(colours, 3));
  // One of each for every dome: whoever clears a dome away leaves these.
  geometry.userData.shared = true;
  return geometry;
}

let boxShape: THREE.BoxGeometry | null = null;
const box = (): THREE.BoxGeometry => (boxShape ??= shaded(new THREE.BoxGeometry(1, 1, 1)));
const SHAPES: Record<string, () => THREE.BufferGeometry> = {
  sphere: () => shaded(new THREE.SphereGeometry(0.5, 18, 12)),
  capsule: () => shaded(new THREE.CapsuleGeometry(0.5, 0.5, 4, 12).scale(1, 2 / 3, 1)),
  cylinder: () => shaded(new THREE.CylinderGeometry(0.5, 0.5, 1, 18)),
  cone: () => shaded(new THREE.ConeGeometry(0.5, 1, 18)),
};
const shapes = new Map<string, THREE.BufferGeometry>();
const shapeOf = (kind: string): THREE.BufferGeometry => {
  if (!SHAPES[kind]) return box();
  let made = shapes.get(kind);
  if (!made) shapes.set(kind, (made = SHAPES[kind]!()));
  return made;
};

export type Mini = {
  /** Hangs under the dome's own group, at its middle on the disc. */
  group: THREE.Group;
  /** The miniature this was last built from. Empty: none yet. */
  key(): string;
  build(mini: OwnMini): void;
  /** The moving platforms in the visible scene. */
  motion(value?: MiniMotion, now?: number): void;
  people(dots: readonly Vec[]): void;
  /** Call every frame it is shown. */
  step(dt: number): void;
  fade(opacity: number): void;
  dispose(): void;
};

/** `size` is the world's width, length and height in its own units; `radius` the dome's, in the shared world's. */
export function createMini(size: { width: number; length: number; height: number }, radius: number): Mini {
  // The world's box, corner to corner, fits under the glass.
  const k = (radius * 0.88) / Math.hypot(size.width / 2, size.length / 2, size.height);
  const lift = BLOCK * k + 0.14;
  const group = new THREE.Group();
  const built = new THREE.Group();
  built.scale.setScalar(k);
  built.position.y = lift;
  const dotGroup = new THREE.Group();
  group.add(built, dotGroup);

  const solid = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true });
  const panel = new THREE.MeshBasicMaterial({ color: SCREEN, transparent: true, side: THREE.DoubleSide });
  // A dot is hidden by what stands in front of it; its glow shows through, so someone behind a wall is still seen to be there.
  const dotCore = new THREE.MeshBasicMaterial({ color: DOT, transparent: true });
  const dotGlow = new THREE.MeshBasicMaterial({ color: DOT, transparent: true, opacity: 0.22, depthTest: false, depthWrite: false });
  const dotShape = new THREE.SphereGeometry(1, 14, 10);
  const dotSize = Math.max(0.3, Math.min(0.55, radius * 0.04));
  const tinted: THREE.MeshBasicMaterial[] = [];
  const panels: THREE.BufferGeometry[] = [];
  const platforms = new Map<string, { mesh: THREE.Mesh; home: Vec }>();
  let motions: MiniMotion["platforms"] = [];
  let clockOffset = 0;
  let held = "";
  let opacity = 1;

  type Dot = { mesh: THREE.Group; to: THREE.Vector3; placed: boolean };
  const dots: Dot[] = [];

  const clear = (): void => {
    platforms.clear();
    motions = [];
    for (const child of [...built.children]) {
      built.remove(child);
      if ((child as THREE.InstancedMesh).isInstancedMesh) (child as THREE.InstancedMesh).dispose();
    }
    for (const material of tinted.splice(0)) material.dispose();
    for (const geometry of panels.splice(0)) geometry.dispose();
  };

  return {
    group,
    key: () => held,
    build(mini) {
      clear();
      held = mini.key;
      if (mini.blocks.length) {
        const blocks = new THREE.InstancedMesh(box(), solid, mini.blocks.length);
        const at = new THREE.Matrix4(), colour = new THREE.Color();
        mini.blocks.forEach((b, i) => {
          at.makeScale(Math.max(0.1, b.size[0]), Math.max(0.1, b.size[1]), Math.max(0.1, b.size[2])).setPosition(b.at[0], b.at[1], b.at[2]);
          blocks.setMatrixAt(i, at);
          blocks.setColorAt(i, colour.set(b.color));
        });
        blocks.instanceMatrix.needsUpdate = true;
        if (blocks.instanceColor) blocks.instanceColor.needsUpdate = true;
        built.add(blocks);
      }
      for (const s of mini.shapes) {
        const material = new THREE.MeshBasicMaterial({ color: s.color, vertexColors: true, transparent: true, opacity });
        tinted.push(material);
        const mesh = new THREE.Mesh(shapeOf(s.shape), material);
        // A plane lies flat and has no thickness to speak of; a panel stands thin.
        const flat = s.shape === "plane";
        mesh.scale.set(Math.max(0.1, s.size[0]), flat ? 0.2 : Math.max(0.1, s.size[1]), Math.max(s.shape === "panel" ? 0.2 : 0.1, s.size[2]));
        mesh.position.set(s.at[0], s.at[1], s.at[2]);
        if (s.turn) mesh.rotation.set(...s.turn);
        if (s.id) platforms.set(s.id, { mesh, home: s.at });
        built.add(mesh);
      }
      for (const s of mini.screens) {
        const shape = new THREE.PlaneGeometry(Math.max(0.5, s.size[0]), Math.max(0.5, s.size[1]));
        panels.push(shape);
        const mesh = new THREE.Mesh(shape, panel);
        mesh.position.set(s.at[0], s.at[1], s.at[2]);
        mesh.rotation.y = s.turn;
        built.add(mesh);
      }
    },
    motion(value, now) {
      for (const { id } of motions) {
        const platform = platforms.get(id);
        if (platform) platform.mesh.position.set(...platform.home);
      }
      motions = value?.key === held ? value.platforms : [];
      if (now !== undefined) clockOffset = now - Date.now();
    },
    people(now) {
      while (dots.length > now.length) dotGroup.remove(dots.pop()!.mesh);
      while (dots.length < now.length) {
        const mesh = new THREE.Group();
        const core = new THREE.Mesh(dotShape, dotCore), glow = new THREE.Mesh(dotShape, dotGlow);
        core.scale.setScalar(dotSize);
        glow.scale.setScalar(dotSize * 2.1);
        core.renderOrder = 13;
        glow.renderOrder = 12;
        mesh.add(glow, core);
        dotGroup.add(mesh);
        dots.push({ mesh, to: new THREE.Vector3(), placed: false });
      }
      now.forEach((p, i) => dots[i]!.to.set(p[0] * k, (p[1] + PERSON / 2) * k + lift, p[2] * k));
    },
    step(dt) {
      const now = Date.now() + clockOffset;
      for (const { id, move } of motions) {
        const platform = platforms.get(id);
        if (!platform) continue;
        const [x, y, z] = platform.home;
        const t = along(move, now);
        platform.mesh.position.set(x + move.delta[0] * t, y + move.delta[1] * t, z + move.delta[2] * t);
      }
      const by = 1 - Math.exp(-dt * DOT_EASE);
      for (const dot of dots) {
        if (dot.placed) dot.mesh.position.lerp(dot.to, by);
        else { dot.mesh.position.copy(dot.to); dot.placed = true; }
      }
    },
    fade(to) {
      opacity = to;
      solid.opacity = to;
      panel.opacity = to;
      dotCore.opacity = to;
      dotGlow.opacity = 0.22 * to;
      for (const material of tinted) material.opacity = to;
    },
    dispose() {
      clear();
      for (const material of [solid, panel, dotCore, dotGlow]) material.dispose();
      dotShape.dispose();
    },
  };
}
