// Sleep: who may nap of its own accord, and which bean bag each sleeper has. A sleeper keeps its bag until it
// wakes, so nobody shifts along when another gets up.
import { bagsOf, nestSpot, wayOut, wayToBed } from "./areas.ts";
import { BAG } from "./areas.ts";
import type { Areas } from "./areas.ts";
import type { Body } from "./body.ts";

/** How many may nap of their own accord at once: about a third of those hatched, and one at least. */
export const nappers = (hatched: number): number => Math.max(1, Math.floor(hatched / 3));

/** True when one more may lie down of its own accord: enough are still at play, and a bean bag is free. */
export function mayNap(all: Body[], areas: Areas): boolean {
  const asleep = all.filter((o) => o.mode === "nap" && !o.up);
  const own = asleep.filter((o) => o.until !== Infinity).length;
  return own < nappers(all.filter((o) => !o.egg).length) && asleep.length < areas.nest.bags;
}

/**
 * Gives each sleeper its place and the way there. `sleepers` are in the order they lay down, without those getting
 * up, who keep their bag until they are off it. One with no place
 * takes the nearest free bean bag; with none free it lies on the floor behind them, and gets up for a bag as soon
 * as one is free.
 */
export function bedDown(sleepers: Body[], everyone: Iterable<Body>, areas: Areas): void {
  const bags = bagsOf(areas.nest);
  const taken = new Set<number>();
  for (const b of everyone) {
    if (b.mode !== "nap") b.bag = -1;
    else if (b.up && b.bag >= 0) taken.add(b.bag);
  }
  for (const b of sleepers) {
    if (b.bag >= 0 && !taken.has(b.bag)) taken.add(b.bag);
    else b.bag = -1;
  }
  for (const b of sleepers) {
    if (b.bag < 0 || b.bag >= bags.length) {
      let best = -1;
      bags.forEach((s, k) => {
        if (!taken.has(k) && (best < 0 || Math.hypot(s.x - b.x, s.z - b.z) < Math.hypot(bags[best]!.x - b.x, bags[best]!.z - b.z))) best = k;
      });
      if (best >= 0) {
        // Asleep on the floor when a bag came free: it stirs and goes over.
        if (b.bag >= 0 && b.there) { b.there = false; b.asleep = Math.min(b.asleep, 0.5); }
        taken.delete(b.bag);
        b.bag = best;
      } else if (b.bag < 0) for (b.bag = bags.length; taken.has(b.bag); ) b.bag++;
      taken.add(b.bag);
    }
    const bed = nestSpot(areas, b.bag);
    // One on the wing comes down on its bag from the air.
    const to = b.flies ? bed : wayToBed(areas.nest, bed, b);
    b.tx = to.x;
    b.tz = to.z;
    // It climbs on only when it is at its own bag.
    b.rest = to === bed ? bed.y : 0;
    b.face = 0.35;
  }
}

/** Where a sleeper's own place is: for one put straight there, not walked. */
export const bedOf = (b: Body, areas: Areas): { x: number; z: number; y: number } => nestSpot(areas, Math.max(0, b.bag));

/**
 * One getting up: it climbs off its bag, which is then free, and heads for the next turn on its way clear of the
 * bean bags. False once it is clear of them.
 */
export function getUp(b: Body, areas: Areas): boolean {
  const bed = b.bag >= 0 ? nestSpot(areas, b.bag) : null;
  const off = bed ? Math.hypot(b.x - bed.x, b.z - bed.z) : 1;
  b.rest = bed ? bed.y * Math.max(0, 1 - off / 0.35) : 0;
  // One on the wing takes off from where it lay, as soon as it is awake.
  if (b.flies) return b.asleep > 0.4;
  if (off >= 0.35) b.bag = -1;
  const to = wayOut(areas.nest, b);
  if (!to) return false;
  b.tx = to.x;
  b.tz = to.z;
  return true;
}

/** How far each bean bag is pressed down, 0 to 1: by whoever lies on it, less while it is still climbing on. */
export function pressed(bodies: Iterable<Body>, areas: Areas): number[] {
  const bags = bagsOf(areas.nest);
  const out = bags.map(() => 0);
  for (const b of bodies) {
    const bag = bags[b.bag];
    if (b.mode === "nap" && bag) out[b.bag] = b.up ? b.rest / (bag.size * BAG.rest) : Math.max(0, 1 - Math.hypot(b.x - bag.x, b.z - bag.z) / 0.35);
  }
  return out;
}
