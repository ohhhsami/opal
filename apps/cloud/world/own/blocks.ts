// A scene's blocks, drawn together (plan/36-own-worlds.md): every block of one material and one size is one mesh
// drawn many times, so four thousand blocks cost a handful of draws. They are all made again when any block changes.
import * as THREE from "three";
import type { Block, Material, Vec } from "@egg/schema/own-world";
import { freeMaterial, materialKey, materialOf, tiledBox } from "./materials.ts";
import { v3, type V3 } from "./model.ts";
import { materialNow, shownNow, type Look } from "./things.ts";

type Spot = { mesh: THREE.InstancedMesh; index: number; at: Vec; size: Vec };

export function createBlocks(root: THREE.Object3D) {
  let meshes: THREE.InstancedMesh[] = [];
  const spots = new Map<string, Spot>();
  let drawn = "";
  const matrix = new THREE.Matrix4(), still = new THREE.Quaternion(), at = new THREE.Vector3(), size = new THREE.Vector3();
  const set = (spot: Spot, off: V3 | null): void => {
    at.set(spot.at[0] + (off?.x ?? 0), spot.at[1] + (off?.y ?? 0), spot.at[2] + (off?.z ?? 0));
    spot.mesh.setMatrixAt(spot.index, matrix.compose(at, still, size.set(...spot.size)));
    spot.mesh.instanceMatrix.needsUpdate = true;
  };
  const free = (): void => {
    for (const mesh of meshes) {
      mesh.geometry.dispose();
      freeMaterial(mesh.material as THREE.Material);
      mesh.dispose();
      root.remove(mesh);
    }
    meshes = [];
    spots.clear();
  };

  return {
    /** Draws the blocks if anything about them changed. */
    sync(blocks: readonly Block[], look: Look): void {
      const ids = new Set(blocks.map((b) => b.id));
      let over = "";
      for (const [key, value] of look.shared) if ((key.startsWith("mat:") || key.startsWith("vis:")) && ids.has(key.slice(4))) over += `${key}=${JSON.stringify(value)};`;
      const next = `${look.build}|${over}|${JSON.stringify(blocks)}`;
      if (next === drawn) return;
      drawn = next;
      free();
      const sets = new Map<string, { material: Material; size: Vec; ghost: boolean; list: Block[] }>();
      for (const b of blocks) {
        const shown = shownNow(b.id, b.hidden, look.shared);
        if (!shown && !look.build) continue;
        const material = materialNow(b.id, b.material, look.shared);
        const key = `${materialKey(material)}|${b.size.join(",")}|${shown}`;
        const one = sets.get(key) ?? { material, size: b.size, ghost: !shown, list: [] };
        one.list.push(b);
        sets.set(key, one);
      }
      for (const one of sets.values()) {
        const mesh = new THREE.InstancedMesh(tiledBox(v3(one.size)), materialOf(one.material, { ghost: one.ghost }), one.list.length);
        // What is built throws the world's coloured shadows, and takes those of what stands on it.
        mesh.castShadow = !one.ghost && one.material.texture !== "glass";
        mesh.receiveShadow = true;
        mesh.userData.ids = one.list.map((b) => b.id);
        one.list.forEach((b, index) => {
          const spot = { mesh, index, at: b.at, size: b.size };
          spots.set(b.id, spot);
          set(spot, null);
        });
        mesh.computeBoundingSphere();
        root.add(mesh);
        meshes.push(mesh);
      }
    },
    /** A block somewhere other than where it was written: a platform on its way. Null puts it back. */
    move(id: string, off: V3 | null): void {
      const spot = spots.get(id);
      if (!spot) return;
      set(spot, off);
      spot.mesh.computeBoundingSphere();
    },
    has: (id: string): boolean => spots.has(id),
    spot: (id: string): { at: Vec; size: Vec } | null => spots.get(id) ?? null,
    picks: (): THREE.Object3D[] => meshes,
    /** Which block a pointer landed on. */
    idAt: (mesh: THREE.Object3D, instance: number | undefined): string | null => (instance === undefined ? null : ((mesh.userData.ids as string[] | undefined)?.[instance] ?? null)),
    free(): void { free(); drawn = ""; },
  };
}
