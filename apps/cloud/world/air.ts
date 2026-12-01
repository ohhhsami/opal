// The air: the room's own motes (packages/shell), at the size of a city. Small soft specks in the palette's
// colours through the depth of the view, nearly still. Their drift past as you fly is what says you moved.
import * as THREE from "three";
import { float, hash, instanceIndex, mix, step, vec3 } from "three/tsl";
import type { Node } from "three/webgpu";
import { STYLE } from "./config.ts";
import type { Ctx } from "./ctx.ts";
import { buildMotes } from "./egg.ts";

/** They fill a box this size that goes with the view, so a large world is never empty of them. */
const LOOK = { count: 2400, box: [1000, 320, 1000], size: [0.34, 0.9], sway: 7, near: [10, 46], far: [300, 620] } as const;
const AHEAD = 260;

export function createAir(ctx: Ctx): { frame(dt: number): void } {
  const motes = buildMotes(false, LOOK);
  // Each speck keeps one colour of the palette for good.
  const pick = hash(instanceIndex.add(77));
  let colour: Node<"vec3"> = vec3(...new THREE.Color(STYLE.accents[0]).toArray());
  STYLE.accents.slice(1).forEach((c, i) => {
    colour = mix(colour, vec3(...new THREE.Color(c).toArray()), step(float((i + 1) / STYLE.accents.length), pick));
  });
  motes.material.colorNode = colour;
  motes.u.opacity.value = 0.62;
  motes.u.clearDepth.value = 0;
  ctx.layers.effects.add(motes.sprite);

  const forward = new THREE.Vector3();
  return {
    frame(dt) {
      motes.u.dt.value = dt;
      motes.u.t.value += dt;
      forward.set(0, 0, -1).applyQuaternion(ctx.camera.quaternion);
      motes.u.centre.value.copy(ctx.camera.position).addScaledVector(forward, AHEAD);
      // The box stays over the ground: looking down from high up does not sink it under the floor.
      motes.u.centre.value.y = Math.max(LOOK.box[1] / 2 + 2, motes.u.centre.value.y);
    },
  };
}
