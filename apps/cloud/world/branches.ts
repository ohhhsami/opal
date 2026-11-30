// The lines of the world: a pale one from each pillar's top to each of its topics, and for the open topic a
// glowing curved branch out to every card. A branch far off is one straight line.
import * as THREE from "three";
import type { WorldPillar, WorldTag } from "@egg/schema/world";
import { WORLD } from "@egg/schema/world";
import type { Tier } from "./card-texture.ts";
import { FAR, STYLE, accents, clamp } from "./config.ts";
import type { Ctx } from "./ctx.ts";
import { flat } from "./standing.ts";

export type Leaf = { id: string; tier: Tier; base: THREE.Vector3; elevation: number };
export type Branches = {
  /** Pillar tops to topics. `at` says where a topic is drawn. */
  link(pillars: Map<string, WorldPillar>, tags: WorldTag[], at: (id: string) => THREE.Vector3 | null): void;
  /** The open topic out to its cards, or with null nothing. */
  fan(from: THREE.Vector3 | null, leaves: Leaf[]): void;
};

const HYSTERESIS = clamp(Math.max(0.08, Math.min(0.18, (WORLD.cell * 0.34) / FAR.branch)), 0.01, 0.3);

function segments(points: number[], opacity: number): THREE.LineSegments {
  const geometry = new THREE.BufferGeometry().setAttribute("position", new THREE.Float32BufferAttribute(points, 3));
  return new THREE.LineSegments(geometry, new THREE.LineBasicMaterial({ color: new THREE.Color(STYLE.line), transparent: true, opacity, fog: false }));
}

/** One branch: a tube of colour round a white core, arched up in the middle, with a bead at each end. */
function branch(start: THREE.Vector3, end: THREE.Vector3, colour: string, radius: number, outer: number, inner: number): THREE.LOD {
  const distance = start.distanceTo(end);
  const middle = start.clone().lerp(end, 0.5);
  middle.y += clamp(distance * 0.18, 2.6, 10.5);
  const curve = new THREE.CatmullRomCurve3([start.clone(), middle, end.clone()]);
  const steps = clamp(Math.round(distance * 2.4), 16, 42);
  const near = new THREE.Group();
  const skin = flat(new THREE.TubeGeometry(curve, steps, radius, 8, false), colour, outer, { depthWrite: false });
  skin.renderOrder = 4;
  const core = flat(new THREE.TubeGeometry(curve, steps, radius * 0.54, 8, false), STYLE.white, inner, { depthWrite: false });
  core.renderOrder = 5;
  const bead = radius * 1.85;
  const first = flat(new THREE.SphereGeometry(bead, 10, 10), colour, 0.28, { depthWrite: false });
  first.position.copy(start);
  first.renderOrder = 4;
  const last = flat(new THREE.SphereGeometry(bead * 0.92, 10, 10), colour, 0.22, { depthWrite: false });
  last.position.copy(end);
  last.renderOrder = 4;
  near.add(skin, core, first, last);

  const far = new THREE.Line(
    new THREE.BufferGeometry().setFromPoints([start.clone(), end.clone()]),
    new THREE.LineBasicMaterial({ color: new THREE.Color(colour), transparent: true, opacity: Math.max(outer, 0.24), fog: false }),
  );
  far.renderOrder = 4;
  const lod = new THREE.LOD();
  lod.addLevel(near, 0);
  lod.addLevel(far, FAR.branch, HYSTERESIS);
  return lod;
}

export function createBranches(ctx: Ctx): Branches {
  let links: THREE.Object3D | null = null;
  let fanned: THREE.Group | null = null;

  return {
    link(pillars, tags, at) {
      if (links) ctx.drop(links);
      links = null;
      const points: number[] = [];
      for (const tag of tags) {
        const pillar = pillars.get(tag.pillar);
        const to = at(tag.id);
        if (pillar && to) points.push(pillar.x, pillar.y + pillar.height, pillar.z, to.x, to.y, to.z);
      }
      if (points.length === 0) return;
      links = segments(points, 0.2);
      ctx.layers.lines.add(links);
    },

    fan(from, leaves) {
      if (fanned) ctx.drop(fanned);
      fanned = null;
      if (!from || leaves.length === 0) return;
      fanned = new THREE.Group();
      const points: number[] = [];
      const start = from.clone().setY(from.y + 0.18);
      for (const leaf of leaves) {
        points.push(from.x, from.y, from.z, leaf.base.x, leaf.base.y, leaf.base.z);
        const c = accents(leaf.id);
        const hero = leaf.tier === "hero";
        const end = leaf.base.clone().setY(leaf.base.y + leaf.elevation * 0.76);
        fanned.add(branch(start, end, hero ? c.primary : c.secondary, hero ? 0.16 : leaf.tier === "standard" ? 0.12 : 0.095, hero ? 0.38 : 0.3, hero ? 0.8 : 0.68));
      }
      fanned.add(segments(points, 0.2));
      ctx.layers.lines.add(fanned);
    },
  };
}
