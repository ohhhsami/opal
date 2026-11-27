import { Group, Mesh } from "three/webgpu";
import type { BufferGeometry } from "three/webgpu";
import { SLING, STORK_SCALE } from "../../../engine/arrival.ts";
import type { StorkFrame } from "../../../engine/arrival.ts";
import { GEO } from "../geometry.ts";
import type { Materials } from "../materials.ts";
import { PINK, WHITE } from "./form.ts";
import { ball, limb, paintPair, pair, part } from "./sdf.ts";
import { solid, wing } from "./sculpt.ts";

const BEAK = "#FF7A2F";
const CLOTH = "#FF6F9F";
const INK = "#221E3D";

let sculpted: BufferGeometry | null = null;

/**
 * The stork, in flight: a white body with its neck out, an orange beak, its legs trailing, and from its beak a
 * cloth sling with the egg in it. Sculpted the same way as the hatchlings, in its own frame with the beak along +z.
 */
export function makeStork(mats: Materials): { group: Group; egg: Mesh; pose: (f: StorkFrame) => void } {
  const [, sy, sz] = SLING;
  // Sculpted once and shared by every stork.
  const body = (sculpted ??= solid([
    part(ball([0, 0, 0], [0.16, 0.14, 0.3]), WHITE),
    part(ball([0, 0.02, 0.16], [0.13, 0.13, 0.15]), WHITE, 0.08),
    part(limb([0, 0.05, 0.22], [0, 0.17, 0.4], 0.075, 0.055), WHITE, 0.06),
    part(ball([0, 0.2, 0.44], [0.09, 0.085, 0.095]), WHITE, 0.05),
    part(limb([0, 0.19, 0.5], [0, 0.135, 0.76], 0.03, 0.01), BEAK, 0.012),
    part(ball([0, 0.03, -0.3], [0.11, 0.035, 0.13], [0.2, 0, 0]), WHITE, 0.05),
    pair(limb([0.05, -0.1, -0.12], [0.04, -0.14, -0.55], 0.018, 0.014), BEAK, 0.015),
    pair(ball([0.04, -0.145, -0.57], [0.03, 0.015, 0.045]), BEAK, 0.01),
    // The sling: a knot at the tip of the beak, two corners of cloth down to where it cradles the egg.
    part(ball([0, 0.125, 0.74], 0.032), CLOTH, 0.01),
    pair(limb([0, 0.125, 0.74], [0.15, sy + 0.12, sz], 0.02, 0.014), CLOTH, 0.02),
    part(ball([0, sy + 0.08, sz], [0.16, 0.1, 0.16]), CLOTH, 0.04),
  ], [paintPair(ball([0.08, 0.17, 0.48], 0.03), PINK, 0.02)], [-0.24, -0.34, -0.66], [0.24, 0.3, 0.84], 0.012));

  const group = new Group();
  const lean = new Group();
  group.add(lean);
  const shadow = (m: Mesh) => { m.castShadow = true; return m; };
  lean.add(shadow(new Mesh(body, mats.clay)));
  for (const s of [1, -1]) {
    const eye = new Mesh(GEO.sphere, mats.eye);
    eye.position.set(0.078 * s, 0.225, 0.465);
    eye.scale.setScalar(0.022);
    const glint = new Mesh(GEO.sphere, mats.glint);
    glint.position.set(0.092 * s, 0.233, 0.474);
    glint.scale.setScalar(0.007);
    lean.add(eye, glint);
  }
  const egg = shadow(new Mesh(GEO.egg, mats.shell));
  egg.position.set(0, sy, sz);
  egg.scale.setScalar(0.44 / STORK_SCALE);
  lean.add(egg);
  // White wings with ink at their tips, laid back flat along the air and beating from the shoulder.
  const wings = [1, -1].map((s) => {
    const pivot = new Group();
    pivot.position.set(0.12 * s, 0.07, 0.04);
    const w = shadow(new Mesh(wing(WHITE, INK), mats.clay));
    w.scale.set(1.05 * s, 1.05, 1.05);
    pivot.add(w);
    lean.add(pivot);
    return pivot;
  });
  group.scale.setScalar(STORK_SCALE);

  const pose = (f: StorkFrame) => {
    group.position.set(f.x, f.y, f.z);
    group.rotation.y = f.heading;
    lean.rotation.x = f.pitch;
    egg.visible = f.carrying;
    wings.forEach((w, k) => w.rotation.set(-1.25, 0, (k === 0 ? 1 : -1) * f.flap));
  };
  return { group, egg, pose };
}
