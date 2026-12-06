// Topics: a lacquer tile in the topic's colour, like a module's tile in the room, hanging beside its pillar and
// turned to whoever looks, with its `#name` on a pill under it. How high each hangs is worked out here, not sent:
// the busiest topic of a pillar hangs highest. Far off, a topic is only its pill. The open one is larger.
import * as THREE from "three";
import type { WorldPillar, WorldTag } from "@egg/schema/world";
import { FAR, accents, clamp, ease, lerp } from "./config.ts";
import type { Billboard, Ctx } from "./ctx.ts";
import { pillTexture } from "./draw.ts";
import { GEO } from "./egg.ts";
import { showing } from "./standing.ts";
import { mats } from "./stuff.ts";

type Topic = {
  data: WorldTag; sig: string; group: THREE.Group; at: THREE.Vector3; open: boolean; grown: number; phase: number;
  detail: THREE.Group; tile: THREE.Mesh; label: Billboard; aspect: number;
  /** How much of it shows: less while it stands before a card being read. `clear` takes it back from sight. */
  seen: number; clear: () => void;
};

export type Topics = {
  /** Makes the topics drawn the ones given, each at its own height beside its pillar. */
  sync(list: WorldTag[], pillars: Map<string, WorldPillar>): void;
  frame(dt: number, t: number): void;
  /** Where a topic is drawn. The vector is the topic's own: do not change it. */
  at(id: string): THREE.Vector3 | null;
  setOpen(id: string | null): void;
};

/** The room's tile is 0.64 across: here it is this many times that. */
const TILE = 15;
const LABEL = { height: 4.6, under: -8.6, farHeight: 5.6 };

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
    const tile = new THREE.Mesh(GEO.tile, mats.tile(c.primary));
    tile.scale.setScalar(TILE);
    tile.castShadow = true;
    // A pearl stud on the tile's face, so it reads as a made thing and not a swatch.
    const stud = new THREE.Mesh(GEO.sphere, mats.shell);
    stud.scale.set(0.085, 0.085, 0.03);
    stud.position.z = 0.092;
    tile.add(stud);
    detail.add(tile);

    const pill = pillTexture(tag.label || tag.id, c.primary, { mark: "hash" });
    const label = ctx.billboard(pill.texture, (LABEL.height * pill.width) / pill.height, LABEL.height, { opacity: 0.96, order: 9 });
    label.position.y = LABEL.under;
    group.add(detail, label);
    ctx.layers.tags.add(group);

    const topic: Topic = { data: tag, sig, group, at, open: false, grown: 0, phase: (tag.depth + tag.angle) * 3.1, detail, tile, label, aspect: pill.width / pill.height, seen: 1, clear: () => undefined };
    // Before a card being read, the tile and its pill thin away (sight.ts).
    const wide = Math.max(TILE * 0.62, (LABEL.height * pill.width) / pill.height / 2);
    topic.clear = ctx.use.sight.add({
      box: new THREE.Box3(new THREE.Vector3(at.x - wide, at.y + LABEL.under - LABEL.height, at.z - wide), new THREE.Vector3(at.x + wide, at.y + TILE * 0.62, at.z + wide)),
      root: detail,
      fade: (shown) => { topic.seen = shown; },
    });
    const pick = (): void => onPick(topic.data);
    ctx.pickables.add({ mesh: tile, shown: () => showing(tile) && topic.seen > 0.5, pick });
    ctx.pickables.add({ mesh: label, shown: () => showing(label) && label.material.opacity > 0.16, pick });
    return topic;
  }

  function drop(old: Topic): void {
    old.clear();
    ctx.drop(old.group);
  }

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
        if (old) drop(old);
        const topic = build(tag, y, sig);
        topic.open = tag.id === openId;
        all.set(tag.id, topic);
      }
      for (const [id, old] of all) if (!seen.has(id)) { drop(old); all.delete(id); }
    },

    at: (id) => all.get(id)?.at ?? null,

    setOpen(id) {
      openId = id;
      for (const topic of all.values()) topic.open = topic.data.id === id;
    },

    frame(dt, t) {
      const eye = ctx.camera.position;
      for (const topic of all.values()) {
        const distance = topic.at.distanceTo(eye);
        const fade = ctx.fadeAt(distance);
        topic.group.visible = fade > 0;
        if (!topic.group.visible) continue;
        const far = distance > FAR.tag * (topic.detail.visible ? 1 + FAR.tagHysteresis : 1);
        const here = active(topic.data.cx, topic.data.cz);
        topic.detail.visible = !far;
        // Far off the pill is all there is, and it is drawn a little larger and where the tile was.
        const size = far ? LABEL.farHeight / LABEL.height : 1;
        topic.label.scale.set(LABEL.height * size * topic.aspect, LABEL.height * size, 1);
        topic.label.position.y = far ? 0 : LABEL.under - topic.grown * 1.4;
        topic.label.material.opacity = (here ? 0.96 : 0.5) * fade * topic.seen;
        if (far) continue;

        topic.grown += ((topic.open ? 1 : 0) - topic.grown) * ease(dt, 8);
        // The tile turns to whoever looks, sways a little as it hangs, and breathes.
        const sway = Math.sin(t * 0.8 + topic.phase);
        topic.tile.rotation.set(Math.sin(t * 0.6 + topic.phase * 1.7) * 0.07, Math.atan2(eye.x - topic.at.x, eye.z - topic.at.z) + sway * 0.16, sway * 0.04);
        topic.tile.position.y = Math.sin(t * 1.1 + topic.phase) * 0.45;
        topic.tile.scale.setScalar(TILE * (1 + topic.grown * 0.22));

      }
    },
  };
}
