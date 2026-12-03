// What a hatchling leaves behind it on its way to what it has to do: its board, a table, its TV, a booth (bits.ts,
// ribbon.ts, drawn by draw.ts). It finds who is on such a way, where each one's body is and what its trail is. In
// each creature's own colours. Nobody on their way: nothing drawn and no frames asked for.
import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef, useSyncExternalStore } from "react";
import type { Engine, SceneSnapshot } from "../../../engine/engine.ts";
import { STAGES } from "../../../types.ts";
import type { RoomObject } from "../../../types.ts";
import { creaturesVersion, onCreatures, resolveCreature } from "../pets/packs.ts";
import { follow, live, shareFor } from "./bits.ts";
import type { Trace } from "./bits.ts";
import { makeTrailDraw } from "./draw.ts";
import { traceOf } from "./own.ts";

const numberOf = (seed: string): number => [...seed].reduce((a, c) => (a * 31 + c.charCodeAt(0)) % 997, 7);

/** One hatchling's way, made from what it is. `key` changes when its body or its stage does. */
function begin(o: RoomObject, accent: string, dark: boolean): { key: string; make: () => Trace } | null {
  const stage = Math.max(0, STAGES.indexOf(o.stage ?? "hatched"));
  if (stage === 0 || o.orb) return null;
  const who = resolveCreature(o.species, o.seed ?? o.id);
  return { key: `${who.ref}|${stage}`, make: () => traceOf(who, stage, numberOf(o.seed ?? o.id), accent, dark) };
}

export function Trails({ engine, snap }: { engine: Engine; snap: SceneSnapshot }) {
  const made = useMemo(makeTrailDraw, []);
  useEffect(() => () => made.dispose(), [made]);
  const s = useRef({ by: new Map<string, { key: string; trace: Trace }>(), list: [] as Trace[], shown: 0, share: 1, look: "" });
  const creatures = useSyncExternalStore(onCreatures, creaturesVersion);
  const look = `${snap.accent}|${snap.dark}|${creatures}`;

  useFrame(({ clock }, delta) => {
    const v = s.current;
    const living = engine.living;
    const time = clock.elapsedTime;
    const room = engine.level === "room" && !engine.reduced;
    v.shown += ((room ? 1 : 0) - v.shown) * (engine.reduced ? 1 : 1 - Math.exp(-delta * 9));
    // A new accent, night or day, or a body made again: every way is begun afresh.
    if (v.look !== look) { v.look = look; v.by.clear(); }

    let moving = 0;
    const seen = new Set<string>();
    for (let k = 0; k < snap.objects.length; k++) {
      const o = snap.objects[k]!;
      if (o.kind !== "hatchling") continue;
      const at = living.life.pose(o.id);
      const what = at ? begin(o, snap.accent, snap.dark) : null;
      if (!at || !what) continue;
      seen.add(o.id);
      let held = v.by.get(o.id);
      if (!held || held.key !== what.key) v.by.set(o.id, (held = { key: what.key, trace: what.make() }));
      // Only on its way to its duty. At play, at rest, there already, aboard the bus or in front of you it leaves
      // nothing: only its place is kept.
      const leaving = room && !o.front && !living.held.has(o.id) && living.life.bound(o.id);
      if (leaving && at.pace > 0.15) moving++;
      // Its body's own height, as it was last drawn: one on the wing is up where its wings have it.
      follow(held.trace, at.x, living.lift.get(o.id) ?? at.y, at.z, time, v.share, leaving);
    }
    v.list.length = 0;
    for (const [id, held] of v.by) {
      if (!seen.has(id) && !live(held.trace, time)) v.by.delete(id);
      else if (live(held.trace, time)) v.list.push(held.trace);
    }
    v.share += (shareFor(moving) - v.share) * Math.min(1, delta * 2);
    if (made.show(v.list, time, engine.camera.position, v.shown)) engine.touch(120);
  });

  return (
    <>
      <primitive object={made.mesh} />
      <primitive object={made.sprite} />
    </>
  );
}
