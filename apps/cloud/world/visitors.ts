// Those on the wing (plan/35-world.md). They keep the air round the topics alive: one alone and thinking, two
// talking, a group, some chasing each other round a topic. Each page makes its own from the topics it has loaded;
// none are sent. A world with no topic yet is not left empty: they gather in the air where a person arrives.
// Those on the ground are the plazas' (plazas.ts).
import * as THREE from "three";
import type { WorldTag } from "@egg/schema/world";
import { carriers } from "./carrier.ts";
import type { Ctx } from "./ctx.ts";
import { advance, build, dispose, hidden, leave, leaving, motion, retarget, type Kind, type Place, type Routine, type Stage } from "./routines.ts";

/** They keep to the topics nearest the person, so they are there to be seen however much of the world is loaded. */
const NEAREST = 6;
/** Further than this to the next topic and they leave and come in again there, in place of a long walk. */
const WALK = 220;
/** Seconds between looks at who should be about: two and a group that left are made again. */
const LOOK_EVERY = 8;

/** Where they gather while the world has no topic: a loose ring in the air round where a person arrives. */
type Spot = { id: string; x: number; y: number; z: number };
const AIR: readonly Spot[] = [
  { id: "air-0", x: 0, y: 34, z: 30 }, { id: "air-1", x: -78, y: 28, z: 6 }, { id: "air-2", x: 74, y: 40, z: -4 },
  { id: "air-3", x: -34, y: 46, z: -70 }, { id: "air-4", x: 46, y: 30, z: -84 },
];

/** Who is about, by how many topics are loaded. One topic is enough for company; more topics, more parties. */
const cast = (topics: number): Kind[] =>
  topics === 0 ? [] : topics < 3 ? ["solo", "pair", "chasePair"] : topics < 6 ? ["solo", "pair", "chasePair", "solo", "group"] : ["solo", "pair", "group", "chasePair", "chaseGroup", "solo"];
/** The same kind twice is two parties: each has a place in the cast. */
const slotOf = (kind: Kind, nth: number): string => `${kind}-${nth}`;

export function init(ctx: Ctx): void {
  const tags = new Map<string, WorldTag>();
  const routines = new Map<string, Routine>();
  const carried = carriers(ctx);
  let made = 0;
  let look = 0;

  /** Where a topic is drawn, which is the page's own doing, or failing that where the world says it is. */
  const spots = (): Spot[] => (tags.size ? [...tags.values()] : [...AIR]);
  const known = (id: string): boolean => (tags.size ? tags.has(id) : AIR.some((a) => a.id === id));
  const whereIs = (id: string): THREE.Vector3 | null => {
    const tag = spots().find((s) => s.id === id);
    if (!tag) return null;
    return ctx.use.land.tagAt(id)?.clone() ?? new THREE.Vector3(tag.x, tag.y, tag.z);
  };

  const stage: Stage = {
    ctx, layer: ctx.layers.visitors,
    at: (r) => (r.tag ? whereIs(r.tag) : null),
    next(r, walking) {
      const me = ctx.me.pos;
      const near = spots().sort((a, b) => (a.x - me.x) ** 2 + (a.z - me.z) ** 2 - ((b.x - me.x) ** 2 + (b.z - me.z) ** 2)).slice(0, NEAREST);
      // A topic nobody else is at, failing that any other, failing that the same again.
      const taken = new Set([...routines.values()].filter((o) => o !== r && o.wanted && o.tag).map((o) => o.tag));
      const free = near.filter((tag) => !taken.has(tag.id) && tag.id !== r.tag);
      const other = near.filter((tag) => tag.id !== r.tag);
      const from = free.length ? free : other.length ? other : near;
      const tag = from[Math.floor(Math.random() * from.length)];
      const at = tag && whereIs(tag.id);
      if (!tag || !at) return null;
      const to: Place = { id: tag.id, at };
      return walking && at.distanceTo(r.anchor) > WALK ? null : to;
    },
  };

  const sync = (): void => {
    const seen = new Map<Kind, number>();
    const wanted = new Map<string, Kind>();
    for (const kind of cast(spots().length)) {
      const nth = seen.get(kind) ?? 0;
      seen.set(kind, nth + 1);
      wanted.set(slotOf(kind, nth), kind);
    }
    for (const [slot, r] of routines) {
      r.wanted = wanted.has(slot);
      const waiting = r.phase === "idle" || r.phase === "cooldown";
      if (!r.wanted) {
        if (waiting && hidden(r)) r.phase = "done";
        else if (!leaving(r)) leave(r, stage);
      } else if (r.tag && !known(r.tag)) {
        // Their topic is no longer loaded: they find another, unless they are on their way somewhere or out of sight.
        if (waiting) r.tag = null;
        else if (r.phase !== "move") retarget(r, stage);
      }
    }
    for (const [slot, kind] of wanted) if (!routines.has(slot)) routines.set(slot, build(stage, kind, (made += 1)));
  };

  ctx.on("land", (land) => {
    tags.clear();
    for (const tag of land.tags) tags.set(tag.id, tag);
    look = LOOK_EVERY;
    sync();
    carried.land(land.things);
  });

  ctx.frame((dt, t) => {
    if ((look -= dt) <= 0) { look = LOOK_EVERY; sync(); }
    for (const [slot, r] of routines) {
      advance(r, stage, dt);
      motion(r, dt, t);
      if (r.phase !== "done") continue;
      dispose(r);
      routines.delete(slot);
    }
    carried.step(dt, t);
  });
}
