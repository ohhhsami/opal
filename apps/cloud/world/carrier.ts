// A new thing is carried in (plan/35-world.md): for ten minutes after it is published, a hatchling flies to where
// it stands with a small lacquer parcel in the thing's colour, and says its title a few times, then goes. Three at
// a time at most; each thing is come back to.
import * as THREE from "three";
import { WORLD, type WorldThing } from "@egg/schema/world";
import { accent } from "./config.ts";
import type { Ctx } from "./ctx.ts";
import { GEO } from "./egg.ts";
import { advance, build, dispose, leave, leaving, motion, type Routine, type Stage } from "./routines.ts";
import { mats } from "./stuff.ts";

const MOST = 1;
/** Seconds before the same thing is carried again. */
const REST = 20;
/** A real person this close to the spot, and the carrier leaves it to them. */
const MET = 18;
const LOOK_EVERY = 0.5;

export function carriers(ctx: Ctx): { land(things: WorldThing[]): void; step(dt: number, t: number): void } {
  const fresh = new Map<string, WorldThing>();
  const out = new Map<string, Routine>();
  const leftAt = new Map<string, number>();
  let made = 0;
  let look = 0;

  const isNew = (thing: WorldThing): boolean => Date.now() - Date.parse(thing.updatedAt) < WORLD.newMinutes * 60_000;
  /** Where the thing stands: its card when its topic is open, else its place by its topic, at the height the topic is drawn. */
  const place = (thing: WorldThing): THREE.Vector3 => {
    const card = ctx.use.land.card(thing.id);
    if (card) return card.at.clone();
    return new THREE.Vector3(thing.x, ctx.use.land.tagAt(thing.tag)?.y ?? thing.y, thing.z);
  };
  const met = (at: THREE.Vector3): boolean => {
    for (const p of ctx.use.net.people().values()) if ((p.x - at.x) ** 2 + (p.y - at.y) ** 2 + (p.z - at.z) ** 2 <= MET * MET) return true;
    return false;
  };
  const stage: Stage = {
    ctx, layer: ctx.layers.visitors,
    at: (r) => { const thing = r.carried && fresh.get(r.carried.key); return thing ? place(thing) : null; },
    next: () => null,
  };

  const send = (): void => {
    const waiting = [...fresh.values()]
      .filter((thing) => isNew(thing) && !out.has(thing.id) && ctx.t - (leftAt.get(thing.id) ?? -Infinity) >= REST)
      .sort((a, b) => (leftAt.get(a.id) ?? -1) - (leftAt.get(b.id) ?? -1) || b.updatedAt.localeCompare(a.updatedAt));
    for (const thing of waiting) {
      if (out.size >= MOST) return;
      const at = place(thing);
      if (met(at)) continue;
      const routine = build(stage, "carrier", (made += 1), { key: thing.id, text: thing.title, label: "New", accent: accent(thing.id) });
      // The parcel hangs under it as it flies.
      const parcel = new THREE.Mesh(GEO.tile, mats.tile(accent(thing.id)));
      parcel.scale.setScalar(6.2);
      parcel.position.set(0, -1.6, 2.4);
      parcel.rotation.x = -0.5;
      parcel.castShadow = true;
      routine.members[0]?.figure.group.add(parcel);
      routine.tag = thing.tag;
      routine.anchor.copy(at);
      out.set(thing.id, routine);
    }
  };

  return {
    land(things) {
      fresh.clear();
      for (const thing of things) if (thing.main && thing.title && isNew(thing)) fresh.set(thing.id, thing);
    },
    step(dt, t) {
      for (const [key, routine] of out) {
        const thing = fresh.get(key);
        if (!thing || !isNew(thing) || met(routine.anchor)) {
          routine.wanted = false;
          if (routine.phase === "idle") routine.phase = "done";
          else if (!leaving(routine)) leave(routine, stage);
        }
        advance(routine, stage, dt);
        motion(routine, dt, t);
        if (routine.phase !== "done") continue;
        dispose(routine);
        out.delete(key);
        leftAt.set(key, t);
      }
      if ((look -= dt) > 0) return;
      look = LOOK_EVERY;
      if (out.size < MOST && fresh.size) send();
    },
  };
}
