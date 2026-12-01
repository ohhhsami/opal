// The strings of the world: a string of small pearls from each pillar's top to each of its topics, hung like a
// garland, and for the open topic a string of lacquer beads in each card's colour, hanging in a shallow curve, out to
// every card. Beads, not lines: nothing in the world is a hairline.
import * as THREE from "three";
import type { WorldPillar, WorldTag } from "@egg/schema/world";
import type { Tier } from "./card-texture.ts";
import { accents, clamp } from "./config.ts";
import type { Ctx } from "./ctx.ts";
import { mats, shared } from "./stuff.ts";

export type Leaf = { id: string; tier: Tier; base: THREE.Vector3; elevation: number };
export type Branches = {
  /** Pillar tops to topics. `at` says where a topic is drawn. */
  link(pillars: Map<string, WorldPillar>, tags: WorldTag[], at: (id: string) => THREE.Vector3 | null): void;
  /** The open topic out to its cards, or with null nothing. */
  fan(from: THREE.Vector3 | null, leaves: Leaf[]): void;
  /** While a card is read its strings step aside: a bead in front of the card would sit on its words. */
  hush(on: boolean): void;
};

/** One bead, round enough at the size it is seen. Every string is many of this one shape. */
const BEAD = shared(new THREE.SphereGeometry(1, 14, 10));
const place = new THREE.Object3D();

/** Beads of one size strung along a curve through the points, about `gap` apart. */
function string(points: THREE.Vector3[], size: number, gap: number, material: THREE.Material): THREE.InstancedMesh {
  const curve = new THREE.CatmullRomCurve3(points);
  const count = clamp(Math.round(curve.getLength() / gap), 3, 90);
  const beads = new THREE.InstancedMesh(BEAD, material, count);
  for (let i = 0; i < count; i += 1) {
    curve.getPointAt((i + 0.5) / count, place.position);
    // A string of beads is a little uneven, as a real one is.
    place.scale.setScalar(size * (i % 4 === 0 ? 1.35 : 1));
    place.updateMatrix();
    beads.setMatrixAt(i, place.matrix);
  }
  beads.instanceMatrix.needsUpdate = true;
  beads.castShadow = true;
  beads.frustumCulled = false;
  return beads;
}

export function createBranches(ctx: Ctx): Branches {
  let links: THREE.Group | null = null;
  let fanned: THREE.Group | null = null;
  let hushed = false;

  return {
    hush(on) {
      hushed = on;
      if (fanned) fanned.visible = !on;
    },
    link(pillars, tags, at) {
      if (links) ctx.drop(links);
      links = null;
      const group = new THREE.Group();
      for (const tag of tags) {
        const pillar = pillars.get(tag.pillar);
        const to = at(tag.id);
        if (!pillar || !to) continue;
        // From the crown of the tower out and down to the topic, sagging like a hung garland.
        const from = new THREE.Vector3(pillar.x, pillar.y + pillar.height - 1, pillar.z);
        const out = to.clone().sub(from).setY(0);
        const far = out.length() || 1;
        out.multiplyScalar(1 / far);
        const leave = from.clone().addScaledVector(out, pillar.radius * 0.7);
        const middle = leave.clone().lerp(to, 0.55);
        middle.y = Math.min(leave.y, to.y) + Math.abs(leave.y - to.y) * 0.3 - far * 0.06;
        const end = to.clone().setY(to.y + 7.4);
        group.add(string([leave, middle, end], 0.42, 3.4, mats.shell));
      }
      if (group.children.length === 0) return;
      links = group;
      ctx.layers.lines.add(links);
    },

    fan(from, leaves) {
      if (fanned) ctx.drop(fanned);
      fanned = null;
      if (!from || leaves.length === 0) return;
      fanned = new THREE.Group();
      fanned.visible = !hushed;
      for (const leaf of leaves) {
        const c = accents(leaf.id);
        const hero = leaf.tier === "hero";
        // The string ends at the foot of the card.
        const end = leaf.base.clone().setY(leaf.base.y + leaf.elevation * 0.16);
        const distance = from.distanceTo(end);
        const middle = from.clone().lerp(end, 0.5);
        // It hangs under its own weight, so it runs below the cards and not across their faces.
        middle.y = Math.min(from.y, end.y) - clamp(distance * 0.12, 1.6, 6);
        fanned.add(string([from.clone(), middle, end], hero ? 0.26 : 0.2, 2.5, mats.tile(hero ? c.primary : c.secondary)));
      }
      ctx.layers.lines.add(fanned);
    },
  };
}
