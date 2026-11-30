// What the person leaves behind when flying: a small white puff every 2.2 units, drifting back and up, growing a
// little and fading in just over a second.
import * as THREE from "three";
import { PERSON, STYLE, clamp } from "./config.ts";
import type { Ctx } from "./ctx.ts";
import { outlineOf, toon } from "./draw.ts";

type Puff = {
  group: THREE.Group; mesh: THREE.Mesh<THREE.SphereGeometry, THREE.MeshToonMaterial>; shell: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  velocity: THREE.Vector3; drift: THREE.Vector3; growth: number; age: number; life: number;
};

export type Trail = {
  /** Call with each move the person makes. Standing still starts the count again. */
  leave(from: THREE.Vector3, to: THREE.Vector3, dt: number): void;
  step(dt: number): void;
};

export function makeTrail(ctx: Ctx): Trail {
  const puffs: Puff[] = [];
  const delta = new THREE.Vector3();
  let gone = 0;

  const puff = (at: THREE.Vector3, travel: THREE.Vector3): void => {
    const group = new THREE.Group();
    group.position.copy(at);
    group.position.y += 1.35;
    const geometry = new THREE.SphereGeometry(0.3 + Math.random() * 0.16, 16, 16);
    const material = toon(STYLE.white);
    material.opacity = 0.94;
    material.depthWrite = false;
    material.fog = false;
    const mesh = new THREE.Mesh(geometry, material);
    const shell = outlineOf(geometry, STYLE.trailOutline, 1.12);
    shell.material.opacity = 0.58;
    mesh.add(shell);
    group.add(mesh);
    ctx.layers.trails.add(group);
    puffs.push({
      group, mesh, shell, age: 0, life: 1.1 + Math.random() * 0.28, growth: 0.18 + Math.random() * 0.16,
      velocity: new THREE.Vector3(-travel.x * 0.018 + (Math.random() - 0.5) * 0.18, 0.08 + Math.random() * 0.1, -travel.z * 0.018 + (Math.random() - 0.5) * 0.18),
      drift: new THREE.Vector3(-travel.x * 0.004, 0.05 + Math.random() * 0.04, -travel.z * 0.004),
    });
  };

  return {
    leave(from, to, dt) {
      delta.subVectors(to, from);
      const distance = delta.length();
      if (distance < 0.02) { gone = 0; return; }
      gone += distance;
      if (gone < PERSON.puffEvery || dt <= 0) return;
      gone = 0;
      puff(from, delta);
    },
    step(dt) {
      for (let i = puffs.length - 1; i >= 0; i -= 1) {
        const p = puffs[i]!;
        p.age += dt;
        const life = clamp(p.age / p.life, 0, 1);
        p.group.position.addScaledVector(p.drift, dt);
        p.group.position.y += dt * 0.08;
        p.mesh.position.addScaledVector(p.velocity, dt);
        p.mesh.scale.setScalar(1 + life * p.growth);
        p.mesh.material.opacity = (1 - life) * 0.88;
        p.shell.material.opacity = (1 - life) * 0.46;
        if (life < 1) continue;
        ctx.drop(p.group);
        puffs.splice(i, 1);
      }
    },
  };
}
