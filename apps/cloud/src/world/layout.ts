// Where everything stands in the world (plan/35-world.md). Pillars in rings round the middle, the biggest in the
// centre; a pillar's topics in orbit round it; a topic's things in a spiral round the topic, the most opened highest.
// Pure arithmetic from ids and counts, so the same things always stand in the same places.
import type { WorldBounds, WorldPillar, WorldTag, WorldThing } from "@egg/schema/world";
import { WORLD } from "@egg/schema/world";
import { hash, type Pillar, type PillarTopic } from "./graph.ts";

const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));
const RING_START = 8;
const TOPICS_PER_RING = 8;
const fixed = (n: number, places = 4): number => Number(n.toFixed(places));
export const cellOf = (value: number): number => Math.floor(value / WORLD.cell);

/** The middle holds one pillar, the ring round it eight, each ring out four more. */
function ringOf(index: number): { ring: number; slot: number; slots: number } {
  if (index === 0) return { ring: 0, slot: 0, slots: 1 };
  let left = index - 1;
  let ring = 1;
  let slots = RING_START;
  while (left >= slots) { left -= slots; ring += 1; slots += 4; }
  return { ring, slot: left, slots };
}

function placePillar(pillar: Pillar, index: number): WorldPillar {
  const radius = 18 + Math.min(40, Math.sqrt(Math.max(1, pillar.tagCount)) * 4);
  const height = 56 + Math.min(144, pillar.coreSize * 10 + pillar.tagCount * 2 + pillar.edgeCount * 0.75);
  const at = ringOf(index);
  const spacing = Math.max(150, WORLD.cell * 2.6 + radius * 2);
  const jitter = ((hash(pillar.id) % 360) * Math.PI) / 1800;
  const angle = at.ring === 0 ? 0 : (2 * Math.PI * at.slot) / at.slots - Math.PI / 2 + jitter;
  const x = at.ring === 0 ? 0 : fixed(Math.cos(angle) * at.ring * spacing);
  const z = at.ring === 0 ? 0 : fixed(Math.sin(angle) * at.ring * spacing);
  return { id: pillar.id, title: pillar.title, x, y: 0, z, radius: fixed(radius), height: fixed(height), levels: WORLD.levels, tagCount: pillar.tagCount, importance: fixed(pillar.tagCount + pillar.edgeCount * 0.5 + pillar.coreSize * 2), cx: cellOf(x), cz: cellOf(z) };
}

function placeTopics(pillar: WorldPillar, rows: PillarTopic[]): WorldTag[] {
  const ranked = [...rows].sort((a, b) => a.rank - b.rank || a.topic.localeCompare(b.topic));
  const byDepth = new Map<number, PillarTopic[]>();
  ranked.forEach((row, index) => {
    const depth = 1 + Math.floor(index / TOPICS_PER_RING);
    byDepth.set(depth, [...(byDepth.get(depth) ?? []), row]);
  });
  const out: WorldTag[] = [];
  for (const [depth, entries] of byDepth) {
    const orbit = pillar.radius + 30 + depth * 24;
    const lift = Math.min(pillar.height - 8, 14 + depth * 14 + Math.max(0, pillar.height * 0.08));
    entries.forEach((row, slot) => {
      const angle = fixed((2 * Math.PI * slot) / Math.max(1, entries.length) + ((hash(row.topic) % 360) * Math.PI) / 1800, 6);
      const x = pillar.x + Math.cos(angle) * orbit;
      const z = pillar.z + Math.sin(angle) * orbit;
      out.push({ id: row.topic, label: row.topic, pillar: pillar.id, x: fixed(x), y: fixed(pillar.y + lift), z: fixed(z), angle, orbit: fixed(orbit), depth, things: 0, shown: 0, cx: cellOf(x), cz: cellOf(z) });
    });
  }
  return out;
}

/** The first three stand out, ten are shown whole, thirty are hinted at, the rest wait to be searched for. */
export function tierOf(rank: number): WorldThing["tier"] {
  if (WORLD.shownPerTopic > 0 && rank > WORLD.shownPerTopic) return "hidden";
  return rank <= 3 ? "hero" : rank <= 10 ? "standard" : rank <= 30 ? "hint" : "hidden";
}

/** Opened often, or new: within three days a thing gets up to six points for being fresh. */
export function popularity(thing: { opens: number; updatedAt: string }, now: Date): number {
  const hours = Math.max(0, (now.getTime() - new Date(thing.updatedAt).getTime()) / 3_600_000);
  return fixed(thing.opens * 4 + Math.max(0, 72 - (Number.isFinite(hours) ? hours : 72)) / 12);
}

const sizeOf = (tier: WorldThing["tier"], ratio: number): number =>
  fixed(tier === "hero" ? 1.4 + ratio * 0.35 : tier === "standard" ? 1.05 + ratio * 0.2 : tier === "hint" ? 0.72 + ratio * 0.12 : 0.48);

export type Listed = { id: string; title: string; about: string; owner: string; kind: "site" | "document" | "post"; together: boolean; updatedAt: string; thumb: string; topics: string[]; opens: number };

function placeThings(tag: WorldTag, pillar: WorldPillar, things: Listed[], now: Date): WorldThing[] {
  const ranked = things.map((t) => ({ t, score: popularity(t, now) })).sort((a, b) => b.score - a.score || b.t.updatedAt.localeCompare(a.t.updatedAt) || a.t.id.localeCompare(b.t.id));
  const top = ranked[0]?.score ?? 0;
  const step = Math.max(10, pillar.height / (pillar.levels + 1));
  const shown = Math.max(1, WORLD.shownPerTopic || 10);
  const perLevel = Math.max(1, Math.ceil(shown / Math.max(1, pillar.levels)));
  return ranked.map(({ t, score }, index) => {
    const rank = index + 1;
    const tier = tierOf(rank);
    const level = Math.max(0, pillar.levels - 1 - Math.floor((Math.min(rank, shown) - 1) / perLevel));
    const angle = GOLDEN_ANGLE * index + ((hash(t.id) % 360) * Math.PI) / 3600;
    const reach = 10 + Math.sqrt(rank) * 5 + (tier === "hidden" ? 12 : 0);
    const x = fixed(tag.x + Math.cos(angle) * reach);
    const z = fixed(tag.z + Math.sin(angle) * reach);
    return {
      id: t.id, tag: tag.id, pillar: pillar.id, main: t.topics[0] === tag.id, x, y: fixed(tag.y + level * step), z, level, rank, score, size: sizeOf(tier, top > 0 ? score / top : 0), tier,
      heading: fixed(Math.atan2(pillar.x - x, pillar.z - z), 6), cx: cellOf(x), cz: cellOf(z),
      title: t.title, about: t.about, owner: t.owner, kind: t.kind, together: t.together, thumb: t.thumb, updatedAt: t.updatedAt, opens: t.opens,
    };
  });
}

export type Laid = { pillars: WorldPillar[]; tags: WorldTag[]; things: WorldThing[]; bounds: WorldBounds };

export function layWorld(pillars: Pillar[], pillarTopics: PillarTopic[], things: Listed[], now: Date): Laid {
  const sorted = [...pillars].sort((a, b) => b.tagCount - a.tagCount || b.edgeCount - a.edgeCount || a.id.localeCompare(b.id));
  const placed = sorted.map(placePillar);
  const tags = placed.flatMap((pillar) => placeTopics(pillar, pillarTopics.filter((row) => row.pillar === pillar.id)));
  const pillarById = new Map(placed.map((p) => [p.id, p]));
  const byTopic = new Map<string, Listed[]>();
  for (const thing of things) for (const topic of new Set(thing.topics)) byTopic.set(topic, [...(byTopic.get(topic) ?? []), thing]);
  const out: WorldThing[] = [];
  for (const tag of tags) {
    const here = placeThings(tag, pillarById.get(tag.pillar)!, byTopic.get(tag.id) ?? [], now);
    tag.things = here.length;
    tag.shown = here.filter((t) => t.tier !== "hidden").length;
    out.push(...here);
  }
  const bounds = { minX: 0, maxX: 0, minZ: 0, maxZ: 0 };
  let first = true;
  for (const p of [placed, tags, out].flat() as { x: number; z: number }[]) {
    if (first) { bounds.minX = bounds.maxX = p.x; bounds.minZ = bounds.maxZ = p.z; first = false; continue; }
    bounds.minX = Math.min(bounds.minX, p.x); bounds.maxX = Math.max(bounds.maxX, p.x);
    bounds.minZ = Math.min(bounds.minZ, p.z); bounds.maxZ = Math.max(bounds.maxZ, p.z);
  }
  return { pillars: placed, tags, things: out, bounds };
}
