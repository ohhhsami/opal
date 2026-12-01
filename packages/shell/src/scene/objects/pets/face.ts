import { Group, Mesh, Quaternion, Vector3 } from "three/webgpu";
import { GEO } from "../geometry.ts";
import type { Materials } from "../materials.ts";
import { meet, outward } from "./mesher.ts";
import type { Sculpt } from "./sculpt.ts";

const FRONT = new Vector3(0, 0, 1);

/** A group resting on the surface in front of (x, y), turned to face the way the surface does. */
function onSurface(sculpt: Sculpt, x: number, y: number, sink: number): Group {
  const g = new Group();
  const p = meet(sculpt.dist, [x, y, 1.2], [0, 0, -1]) ?? [x, y, 0.3];
  const n = outward(sculpt.dist, p);
  // Faces mostly forward, so both eyes look the same way even on a round head.
  const facing = new Vector3(n[0] * 0.55, n[1] * 0.55, n[2] * 0.55 + 0.45).normalize();
  g.position.set(p[0] - n[0] * sink, p[1] - n[1] * sink, p[2] - n[2] * sink);
  g.quaternion.copy(new Quaternion().setFromUnitVectors(FRONT, facing));
  return g;
}

export type Face = {
  nodes: Group[];
  /** `open` 0 shut to 1 open, `happy` 0 to 1, `glance` -1 left to 1 right, `say` how far the mouth is open on a word. */
  set(open: number, happy: number, glance: number, say?: number): void;
};

/** The parts of a face that move: two wet eyes that blink, glance and close into a smile, and a mouth for those that have one. */
export function makeFace(sculpt: Sculpt, mats: Materials): Face {
  const { eyes, mouth } = sculpt.form;
  const r = eyes.r;
  const nodes: Group[] = [];
  const open: Mesh[] = [];
  const shut: Mesh[] = [];
  const balls: Group[] = [];

  // Two eyes, one in the middle, or none at all: a face that is drawn on has no need of these.
  for (const side of eyes.none ? [] : eyes.x === 0 ? [1] : [1, -1]) {
    const g = onSurface(sculpt, eyes.x * side, eyes.y, r * 0.18);
    const ballGroup = new Group();
    const eye = new Mesh(GEO.sphere, mats.eye);
    eye.scale.set(r, r * 1.22, r * 0.5);
    const big = new Mesh(GEO.sphere, mats.glint);
    big.position.set(-r * 0.3, r * 0.5, r * 0.42);
    big.scale.setScalar(r * 0.3);
    const small = new Mesh(GEO.sphere, mats.glint);
    small.position.set(r * 0.32, -r * 0.42, r * 0.42);
    small.scale.setScalar(r * 0.15);
    ballGroup.add(eye, big, small);
    // The closed, smiling eye: an arch.
    const arch = new Mesh(GEO.arc, mats.eye);
    arch.scale.set(r * 0.95, r * 0.95, r * 0.8);
    arch.position.set(0, -r * 0.35, r * 0.1);
    arch.visible = false;
    g.add(ballGroup, arch);
    nodes.push(g);
    open.push(eye);
    shut.push(arch);
    balls.push(ballGroup);
  }

  let gape: Mesh | null = null;
  const m = r * 0.62;
  if (mouth !== undefined) {
    const g = onSurface(sculpt, 0, mouth, 0);
    for (const side of [1, -1]) {
      const curve = new Mesh(GEO.arc, mats.eye);
      curve.scale.set(m, m * 0.8, m * 0.9);
      curve.rotation.z = Math.PI;
      curve.position.set(side * m, m * 0.5, 0);
      g.add(curve);
    }
    gape = new Mesh(GEO.sphere, mats.mouth);
    gape.position.set(0, -m * 0.25, -m * 0.1);
    g.add(gape);
    nodes.push(g);
  }

  return {
    nodes,
    set(openness, happy, glance, say = 0) {
      const smiling = happy > 0.5;
      for (let i = 0; i < balls.length; i++) {
        balls[i]!.visible = !smiling;
        shut[i]!.visible = smiling;
        balls[i]!.scale.set(1, Math.max(0.08, openness), 1);
        balls[i]!.position.x = glance * r * 0.22;
      }
      if (gape) {
        const wide = Math.max(happy, say * 0.75);
        gape.visible = wide > 0.05;
        gape.scale.set(m * 0.95, m * 1.25 * wide, m * 0.45);
      }
    },
  };
}
