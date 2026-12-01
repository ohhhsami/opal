// What the person leaves behind when flying: a small pearl bead every few units, drifting back and up and
// shrinking to nothing in just over a second. A fixed handful of beads is used over and over.
import * as THREE from "three";
import { PERSON, clamp } from "./config.ts";
import type { Ctx } from "./ctx.ts";
import { GEO } from "./egg.ts";
import { mats } from "./stuff.ts";

type Bead = { mesh: THREE.Mesh; drift: THREE.Vector3; size: number; age: number; life: number };

export type Trail = {
  /** Call with each move the person makes. Standing still starts the count again. */
  leave(from: THREE.Vector3, to: THREE.Vector3, dt: number): void;
  step(dt: number): void;
};

const MOST = 28;

export function makeTrail(ctx: Ctx): Trail {
  const beads: Bead[] = Array.from({ length: MOST }, () => {
    const mesh = new THREE.Mesh(GEO.sphere, mats.shell);
    mesh.visible = false;
    ctx.layers.trails.add(mesh);
    return { mesh, drift: new THREE.Vector3(), size: 0, age: 0, life: 0 };
  });
  const delta = new THREE.Vector3();
  let gone = 0;
  let next = 0;

  return {
    leave(from, to, dt) {
      delta.subVectors(to, from);
      const distance = delta.length();
      if (distance < 0.02) { gone = 0; return; }
      gone += distance;
      if (gone < PERSON.puffEvery || dt <= 0) return;
      gone = 0;
      const bead = beads[(next = (next + 1) % MOST)]!;
      bead.mesh.position.set(from.x + (Math.random() - 0.5) * 2.4, from.y + 3.2 + (Math.random() - 0.5) * 2.4, from.z + (Math.random() - 0.5) * 2.4);
      bead.drift.set(-delta.x * 0.4 + (Math.random() - 0.5) * 0.6, 0.5 + Math.random() * 0.6, -delta.z * 0.4 + (Math.random() - 0.5) * 0.6);
      bead.size = 0.34 + Math.random() * 0.3;
      bead.age = 0;
      bead.life = 1.1 + Math.random() * 0.4;
      bead.mesh.visible = true;
    },
    step(dt) {
      for (const bead of beads) {
        if (!bead.mesh.visible) continue;
        bead.age += dt;
        const life = clamp(bead.age / bead.life, 0, 1);
        bead.mesh.position.addScaledVector(bead.drift, dt);
        // It swells for a moment as it is let go of, then goes to nothing.
        bead.mesh.scale.setScalar(Math.max(0.001, bead.size * Math.sin(Math.PI * Math.min(1, life * 1.2 + 0.18)) ** 0.7 * (1 - life * 0.4)));
        if (life >= 1) bead.mesh.visible = false;
      }
    },
  };
}
