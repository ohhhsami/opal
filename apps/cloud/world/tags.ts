// Topics: a small ringed ball beside its pillar with a `#label` above it. How high each hangs is worked out here,
// not sent: the busiest topic of a pillar hangs highest. Far off, a topic is only its label.
import * as THREE from "three";
import type { WorldPillar, WorldTag } from "@egg/schema/world";
import { WORLD } from "@egg/schema/world";
import { FAR, STYLE, accents, clamp, lerp } from "./config.ts";
import type { Billboard, Ctx } from "./ctx.ts";
import { labelTexture, outlineOf, toon } from "./draw.ts";
import { flat, glow, showing, type Flat } from "./standing.ts";

type Topic = {
  data: WorldTag; sig: string; group: THREE.Group; at: THREE.Vector3; open: boolean; speed: number;
  ring: Flat; halo: Flat; outline: Flat; centre: THREE.Mesh<THREE.BufferGeometry, THREE.MeshToonMaterial>;
  beacon: Billboard; label: Billboard; far: Billboard;
};

export type Topics = {
  /** Makes the topics drawn the ones given, each at its own height beside its pillar. */
  sync(list: WorldTag[], pillars: Map<string, WorldPillar>): void;
  frame(dt: number, t: number): void;
  /** Where a topic is drawn. The vector is the topic's own: do not change it. */
  at(id: string): THREE.Vector3 | null;
  setOpen(id: string | null): void;
};

const weightOf = (tag: WorldTag): number => Math.max(0, tag.things, tag.shown);

/** How high each topic hangs: between about a quarter and nine tenths of its pillar, by how busy it is among its siblings. */
export function topicHeights(tags: WorldTag[], pillars: Map<string, WorldPillar>): Map<string, number> {
  const out = new Map<string, number>();
  const groups = new Map<string, WorldTag[]>();
  for (const tag of tags) groups.set(tag.pillar, [...(groups.get(tag.pillar) ?? []), tag]);
  for (const [pillarId, siblings] of groups) {
    const pillar = pillars.get(pillarId);
    if (!pillar) { for (const tag of siblings) out.set(tag.id, tag.y); continue; }
    siblings.sort((a, b) => weightOf(b) - weightOf(a) || b.shown - a.shown || a.depth - b.depth || a.id.localeCompare(b.id));
    const weights = siblings.map(weightOf);
    const least = Math.min(...weights);
    const most = Math.max(...weights);
    const low = Math.min(pillar.height - 18, Math.max(20, pillar.height * 0.24));
    const high = Math.min(pillar.height - 10, Math.max(low + 20, pillar.height * 0.9));
    siblings.forEach((tag, rank) => {
      const byRank = siblings.length <= 1 ? 0.72 : 1 - rank / Math.max(1, siblings.length - 1);
      const byWeight = most > least ? (weightOf(tag) - least) / Math.max(1, most - least) : byRank;
      out.set(tag.id, pillar.y + lerp(low, high, clamp(byWeight * 0.78 + byRank * 0.22, 0, 1)));
    });
  }
  return out;
}

export function createTopics(ctx: Ctx, active: (cx: number, cz: number) => boolean, onPick: (tag: WorldTag) => void): Topics {
  const all = new Map<string, Topic>();
  let openId: string | null = null;

  function build(tag: WorldTag, y: number, sig: string): Topic {
    const c = accents(tag.id);
    const group = new THREE.Group();
    const at = new THREE.Vector3(tag.x, y, tag.z);
    group.position.copy(at);
    const detail = new THREE.Group();

    const ring = flat(new THREE.TorusGeometry(3.2, 0.28, 10, 32), c.primary, 0.58);
    ring.rotation.x = Math.PI / 2;
    const halo = flat(new THREE.RingGeometry(4.4, 5.5, 40), c.secondary, 0.12, { side: THREE.DoubleSide });
    halo.rotation.x = Math.PI / 2;
    halo.position.y = 0.1;
    const ball = new THREE.SphereGeometry(1.45, 18, 18);
    const outline = outlineOf(ball, c.primary, 1.18);
    const centre = new THREE.Mesh(ball, toon(STYLE.white));
    centre.material.opacity = 0.96;
    const beacon = ctx.billboard(glow("rgba(255, 255, 255, 0.78)", c.secondary, `${c.primary}44`), 12, 12, { opacity: 0.28, order: 8 });
    beacon.position.y = 0.2;

    const face = labelTexture(tag.label || tag.id, c.primary);
    const width = clamp(15 + tag.label.length * 0.5, 18, 30);
    const label = ctx.billboard(face, width, width * (160 / 768), { opacity: 0.76, depthTest: false, order: 9 });
    label.position.y = 7.9;
    detail.add(ring, halo, outline, centre, beacon, label);

    const farWidth = clamp(10 + tag.label.length * 0.32, 12, 20);
    const far = ctx.billboard(face, farWidth, farWidth * (140 / 640), { opacity: 0.9, depthTest: false, order: 8 });
    far.position.y = 5.8;

    const lod = new THREE.LOD();
    lod.addLevel(detail, 0);
    lod.addLevel(far, FAR.tag, FAR.tagHysteresis);
    group.add(lod);
    ctx.layers.tags.add(group);

    const topic: Topic = { data: tag, sig, group, at, open: false, speed: 0.18 + tag.depth * 0.05, ring, halo, outline, centre, beacon, label, far };
    const pick = (): void => onPick(topic.data);
    ctx.pickables.add({ mesh: centre, shown: () => showing(centre) && centre.material.opacity > 0.16, pick });
    ctx.pickables.add({ mesh: label, shown: () => showing(label) && label.material.opacity > 0.16, pick });
    ctx.pickables.add({ mesh: far, shown: () => showing(far) && far.material.opacity > 0.16, pick });
    return topic;
  }

  const mark = (topic: Topic): void => {
    topic.open = topic.data.id === openId;
    topic.centre.scale.setScalar(topic.open ? 1.18 : 1);
  };

  return {
    sync(list, pillars) {
      const heights = topicHeights(list, pillars);
      const seen = new Set<string>();
      for (const tag of list) {
        seen.add(tag.id);
        const y = heights.get(tag.id) ?? tag.y;
        const sig = [tag.x, y, tag.z, tag.depth, tag.label].join("|");
        const old = all.get(tag.id);
        if (old?.sig === sig) { old.data = tag; continue; }
        if (old) ctx.drop(old.group);
        const topic = build(tag, y, sig);
        mark(topic);
        all.set(tag.id, topic);
      }
      for (const [id, old] of all) if (!seen.has(id)) { ctx.drop(old.group); all.delete(id); }
    },

    at: (id) => all.get(id)?.at ?? null,

    setOpen(id) {
      openId = id;
      for (const topic of all.values()) mark(topic);
    },

    frame(dt, t) {
      const eye = ctx.camera.position;
      for (const topic of all.values()) {
        topic.ring.rotation.z += dt * topic.speed;
        topic.halo.rotation.z -= dt * topic.speed * 0.62;
        const here = active(topic.data.cx, topic.data.cz);
        const far = 1 - ctx.fadeAt(topic.at.distanceTo(eye), WORLD.fogNear * 0.8);
        const open = topic.open;
        topic.label.material.opacity = open ? (here ? 0.96 - far * 0.16 : 0.52 - far * 0.12) : (here ? 0.74 - far * 0.2 : 0.32 - far * 0.08);
        topic.beacon.material.opacity = open ? (here ? 0.18 + far * 0.08 : 0.22 + far * 0.1) : (here ? 0.2 + far * 0.18 : 0.24 + far * 0.12);
        topic.ring.material.opacity = open ? (here ? 0.74 + far * 0.12 : 0.32 + far * 0.08) : (here ? 0.34 + far * 0.16 : 0.18 + far * 0.1);
        topic.halo.material.opacity = open ? (here ? 0.24 + far * 0.08 : 0.12 + far * 0.06) : (here ? 0.1 + far * 0.08 : 0.06 + far * 0.05);
        topic.outline.material.opacity = open ? (here ? 0.92 : 0.48) : (here ? 0.74 : 0.36);
        topic.centre.material.opacity = open ? (here ? 1 : 0.54) : (here ? 0.86 : 0.34);
        topic.far.position.y = 5.8 + Math.sin(t * (0.8 + topic.speed) + topic.speed * 10) * 0.18;
        topic.far.material.opacity = open ? (here ? 0.86 - far * 0.14 : 0.46 - far * 0.1) : (here ? 0.72 - far * 0.18 : 0.3 - far * 0.08);
      }
    },
  };
}
