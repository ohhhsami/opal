// Thinning what is solid. The world's materials are everyone's and most are not see-through, so a thing cannot fade
// by itself. While it does, each of its parts wears a see-through copy of its own material, and gets its own back
// when it is whole again. A copy's shader is written before it is worn (late-shaders.ts leaves a thing undrawn
// while its shader is written), so a thing never goes out for a moment on its way to fading (E14).
import * as THREE from "three";
import type { Ctx } from "./ctx.ts";

/** Drawn after the card being read (14, cards.ts), so a thinning thing blends over it and not under. */
const ORDER = 40;

export type Ghost = {
  /** True once every part can wear its copy without a wait. Asking starts the writing. */
  ready(): boolean;
  /** How much of it shows: 1 is itself again. Call every frame while it is less. */
  set(shown: number): void;
  /** Gives every part its own material back and lets go of the copies. Call before the thing is dropped. */
  dispose(): void;
};

type Worn = { own: THREE.Material; copy: THREE.Material; order: number; shadow: boolean };

/** Which shaders are written, by what they are written for. True: ready. False: being written. */
const written = new Map<string, boolean>();
const standIns = new Map<string, THREE.BufferGeometry>();

/** A shader is written for a material, for what a shape carries, and for whether shadows fall on it. */
function shape(geometry: THREE.BufferGeometry): string {
  return Object.entries(geometry.attributes).map(([name, a]) => `${name}:${a.itemSize}:${a.array.constructor.name}`).sort().join(",");
}

/** One triangle that carries what a shape carries: the shader is the same, and the shape itself is not held on to. */
function standIn(geometry: THREE.BufferGeometry): THREE.BufferGeometry {
  if (Object.keys(geometry.morphAttributes).length > 0) return geometry;
  const key = shape(geometry);
  let made = standIns.get(key);
  if (made) return made;
  made = new THREE.BufferGeometry();
  for (const [name, a] of Object.entries(geometry.attributes)) {
    const Kind = a.array.constructor as new (length: number) => THREE.TypedArray;
    made.setAttribute(name, new THREE.BufferAttribute(new Kind(a.itemSize * 3), a.itemSize, a.normalized));
  }
  made.userData.shared = true;
  standIns.set(key, made);
  return made;
}

function seeThrough(own: THREE.Material): THREE.Material {
  const copy = own.clone();
  copy.transparent = true;
  copy.userData.ghost = true;
  return copy;
}

const solid = (node: THREE.Object3D): node is THREE.Mesh<THREE.BufferGeometry, THREE.Material> => {
  const mesh = node as THREE.Mesh;
  if (!mesh.isMesh || (mesh as THREE.InstancedMesh).isInstancedMesh || (mesh as THREE.SkinnedMesh).isSkinnedMesh) return false;
  // A part that draws no colour (it only hides) has nothing to thin.
  return !Array.isArray(mesh.material) && mesh.material.colorWrite !== false;
};

export function ghost(ctx: Ctx, root: THREE.Object3D): Ghost {
  const copies = new Map<THREE.Material, THREE.Material>();
  const worn = new Map<THREE.Mesh, Worn>();

  function restore(): void {
    for (const [mesh, w] of worn) {
      if (mesh.material === w.copy) mesh.material = w.own;
      mesh.renderOrder = w.order;
      mesh.castShadow = w.shadow;
    }
    worn.clear();
  }

  return {
    ready() {
      let all = true;
      const fresh: string[] = [];
      const probes = new THREE.Group();
      root.traverse((node) => {
        if (!solid(node) || node.material.userData.ghost) return;
        const key = `${node.material.uuid}|${shape(node.geometry)}|${node.receiveShadow}`;
        const state = written.get(key);
        if (state) return;
        all = false;
        if (state === false) return;
        written.set(key, false);
        fresh.push(key);
        const probe = new THREE.Mesh(standIn(node.geometry), seeThrough(node.material));
        probe.receiveShadow = node.receiveShadow;
        probes.add(probe);
      });
      if (fresh.length > 0) void ctx.warm(probes).then(() => { for (const key of fresh) written.set(key, true); });
      return all;
    },

    set(shown) {
      if (shown >= 1) { if (worn.size > 0) restore(); return; }
      root.traverse((node) => {
        if (!solid(node)) return;
        let w = worn.get(node);
        // Not worn yet, or its owner gave it another material since.
        if (!w || node.material !== w.copy) {
          if (node.material.userData.ghost) return;
          let copy = copies.get(node.material);
          if (!copy) copies.set(node.material, (copy = seeThrough(node.material)));
          w = { own: node.material, copy, order: w?.order ?? node.renderOrder, shadow: w?.shadow ?? node.castShadow };
          worn.set(node, w);
          node.material = copy;
          node.renderOrder = ORDER + w.order;
        }
        w.copy.opacity = w.own.opacity * shown;
        node.castShadow = w.shadow && shown > 0.5;
      });
    },

    dispose() {
      restore();
      for (const copy of copies.values()) copy.dispose();
      copies.clear();
    },
  };
}
