import * as THREE from "three";
import type { Ctx } from "./ctx.ts";
import { makeNightLamps } from "./egg.ts";
import { near } from "./near-light.ts";
import { YARD, yardsOf, type YardFrame } from "./plaza-layout.ts";
import { YARD_TOP } from "./pillars.ts";

/** Fixtures stay at each yard. Only the closest yard needs three physical lights. */
export function worldLamps(ctx: Ctx) {
  const { group: fixture, lights } = makeNightLamps(YARD.reach);
  const offsets = lights.map((light) => light.position.clone());
  const stands = new THREE.Group();
  const scale = YARD.scale;
  for (const light of lights) {
    ctx.scene.add(near(light));
    light.distance *= scale;
    light.intensity *= scale ** 2;
  }
  ctx.scene.add(stands);
  const lamps = new Map<string, THREE.Group>();
  function sync(yards: (YardFrame & { y: number })[]) {
    const seen = new Set<string>();
    for (const yard of yards) {
      const id = [yard.x, yard.z, yard.y, yard.yaw].join("/");
      seen.add(id);
      if (lamps.has(id)) continue;
      const stand = fixture.clone();
      stand.position.set(yard.x, yard.y, yard.z);
      stand.rotation.y = yard.yaw;
      stand.scale.set(-scale, scale, scale);
      stands.add(stand);
      lamps.set(id, stand);
    }
    for (const [id, stand] of lamps) if (!seen.has(id)) { stands.remove(stand); lamps.delete(id); }
  }
  const arrival = { x: 0, z: 0, y: 0.05, yaw: 0 };
  sync([arrival]);
  ctx.on("land", ({ pillars }) => {
    const yards = pillars.flatMap((p) => yardsOf(p).map((yard) => ({ ...yard, y: p.y + YARD_TOP })));
    sync(yards.length ? yards : [arrival]);
  });
  return {
    show(on: boolean) {
      stands.visible = on;
      for (const light of lights) light.visible = on;
      ctx.scene.userData.studioLamps = on ? lights : undefined;
    },
    frame() {
      if (!stands.visible) return;
      let nearest: THREE.Group | undefined;
      let distance = Infinity;
      for (const stand of lamps.values()) {
        stand.visible = stand.position.distanceToSquared(ctx.camera.position) < (stand.visible ? 290 : 265) ** 2;
        const d = stand.position.distanceToSquared(ctx.me.pos);
        if (d < distance) { distance = d; nearest = stand; }
      }
      if (!nearest) return;
      nearest.updateWorldMatrix(true, false);
      lights.forEach((light, i) => light.position.copy(offsets[i]!).applyMatrix4(nearest.matrixWorld));
    },
  };
}
