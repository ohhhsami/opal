// The hatchlings of the plazas: who lives where, and how many. Every pillar has a yard at each end of its plaza
// (yard.ts). The yards nearest what the person is looking at are full, those further off hold a few, and far ones
// none, so a world of any size has the same number of creatures to draw, and a world with one pillar is as lived
// in as a city.
import type { WorldPillar } from "@egg/schema/world";
import type { Ctx } from "./ctx.ts";
import { YARD_TOP } from "./pillars.ts";
import { yardsOf } from "./plaza-layout.ts";
import { makeYard, type Yard } from "./yard.ts";

/** How many hatchlings the nearest yards hold, nearest first. Past these, a yard is empty. */
const FILL = [10, 8, 6, 5, 4, 4, 3, 3] as const;
/** A yard further than this from the view holds nobody, however few yards there are. */
const SEEN = 520;
/** Near is measured from a point this far ahead of the person, the way the view looks: what is looked at fills first. */
const AHEAD = 60;
/** Seconds between counts of who is near. */
const COUNT_EVERY = 1.2;

export function init(ctx: Ctx): void {
  const yards = new Map<string, Yard>();
  let pillars: WorldPillar[] = [];
  let countIn = 0;

  const count = (): void => {
    const eye = ctx.camera.position;
    const lookX = ctx.me.pos.x - Math.sin(ctx.me.yaw) * AHEAD, lookZ = ctx.me.pos.z - Math.cos(ctx.me.yaw) * AHEAD;
    const wanted = new Map<string, { pillar: WorldPillar; side: number; far: number }>();
    for (const pillar of pillars) {
      yardsOf(pillar).forEach((frame, side) => {
        if (Math.hypot(frame.x - eye.x, frame.z - eye.z) >= SEEN) return;
        // A yard already lived in counts as a little nearer, so two at the same distance do not keep trading places.
        const key = `${pillar.id}-${side}`;
        wanted.set(key, { pillar, side, far: Math.hypot(frame.x - lookX, frame.z - lookZ) - (yards.has(key) ? 14 : 0) });
      });
    }
    const near = [...wanted.entries()].sort((a, b) => a[1].far - b[1].far).slice(0, FILL.length);
    const keep = new Set(near.map(([key]) => key));
    for (const [key, yard] of yards) {
      if (keep.has(key)) continue;
      yard.dispose();
      yards.delete(key);
    }
    near.forEach(([key, { pillar, side }], rank) => {
      let yard = yards.get(key);
      if (!yard) yards.set(key, (yard = makeYard(ctx, key, yardsOf(pillar)[side]!, pillar.y + YARD_TOP)));
      yard.fill(FILL[rank]!);
    });
  };

  ctx.on("land", (land) => {
    pillars = land.pillars;
    // A pillar that moved or went takes its yards with it.
    const known = new Set(pillars.flatMap((p) => [`${p.id}-0`, `${p.id}-1`]));
    for (const [key, yard] of yards) if (!known.has(key)) { yard.dispose(); yards.delete(key); }
    countIn = 0;
  });

  ctx.frame((dt, t) => {
    if ((countIn -= dt) <= 0) { countIn = COUNT_EVERY; count(); }
    // A yard behind the view still lives, so turning round finds it as it would be.
    for (const yard of yards.values()) yard.step(dt, t);
  });
}
