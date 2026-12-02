// How hatchlings keep out of each other's way: they steer round whoever is ahead, and where two would still
// overlap they are moved apart, so no two ever share the floor.
import { inPen, onPen, penEdge } from "./areas.ts";
import type { Areas } from "./areas.ts";

/** How much floor one hatchling takes: no two stand closer than twice this. */
export const BODY = 0.25;
/** What a hatchling is doing while it is loose in the pen. */
export const ROAMING = ["wander", "chase", "flee", "kick", "lead", "follow"];

export type Mover = { id: string; x: number; z: number; tx: number; tz: number; asleep: number; other: string | null; mode: string; there: boolean; aloft?: boolean };

/** The way to go, bent round whoever stands in it, so nobody has to be shoved aside. */
export function around(bodies: Iterable<Pick<Mover, "id" | "x" | "z" | "asleep" | "aloft">>, b: Mover, ux: number, uz: number, left: number): [number, number] {
  let x = ux;
  let z = uz;
  for (const o of bodies) {
    // One in the air and one on the floor are not in each other's way.
    if (o === b || o.id === b.other || o.asleep > 0.5 || !!o.aloft !== !!b.aloft) continue;
    const ox = o.x - b.x;
    const oz = o.z - b.z;
    const d = Math.hypot(ox, oz);
    const ahead = (ox * ux + oz * uz) / (d || 1);
    // Only someone close, in front, and well short of where it is going: never circle the place it wants.
    if (d > BODY * 4.4 || d < 0.001 || ahead < 0.2 || d > left - BODY) continue;
    const side = ux * oz - uz * ox >= 0 ? 1 : -1;
    const push = ((BODY * 4.4 - d) / (BODY * 4.4)) * 1.6 * ahead;
    // Pass on the side it is already leaning to.
    x += uz * side * push - (ox / d) * push * 0.3;
    z += -ux * side * push - (oz / d) * push * 0.3;
  }
  const n = Math.hypot(x, z) || 1;
  return [x / n, z / n];
}

/** No two bodies share the floor. One that is standing at its place holds it; one on the move gives way. */
export function apart(bodies: Mover[], areas: Areas): void {
  const up = bodies;
  const fixed = (b: Mover) => b.asleep > 0.5 || (b.there && (b.mode === "work" || b.mode === "catch" || b.mode === "bounce" || b.mode === "nap" || b.mode === "meet" || b.mode === "game" || b.mode === "call"));
  const loose = up.filter((b) => ROAMING.includes(b.mode) && !b.aloft);
  // One pressed against the pen's edge cannot give way outward, so it slides along the edge instead. In a corner
  // that carries it out along one side: being kept in the pen straight after sees to which.
  const pinned = new Set<Mover>();
  const slide = (b: Mover, dx: number, dz: number, by: number) => {
    const edge = penEdge(areas, b.x, b.z, 0.05);
    const n = Math.hypot(edge.x, edge.z);
    if (!n) { const d = Math.hypot(dx, dz) || 1; b.x += (dx / d) * by; b.z += (dz / d) * by; return; }
    const sign = -edge.z * dx + edge.x * dz >= 0 ? 1 : -1;
    b.x += (-edge.z / n) * sign * by;
    b.z += (edge.x / n) * sign * by;
  };
  // Only those in the pen are kept in it: one on its way back from somewhere else walks in.
  const kept = loose.filter((b) => onPen(areas, b.x, b.z, 0.05));
  for (let pass = 0; pass < 6; pass++) {
    for (let i = 0; i < up.length; i++) for (let j = i + 1; j < up.length; j++) {
      const p = up[i]!;
      const q = up[j]!;
      let dx = q.x - p.x;
      let dz = q.z - p.z;
      let d = Math.hypot(dx, dz);
      if (d >= BODY * 2 || !!p.aloft !== !!q.aloft) continue;
      if (d < 0.001) { dx = Math.cos(i * 2.4 + j); dz = Math.sin(i * 2.4 + j); d = 1; }
      const over = BODY * 2 - d;
      const pf = fixed(p);
      const qf = fixed(q);
      const ps = pf && !qf ? 0 : qf && !pf ? 1 : 0.5;
      const qs = 1 - ps;
      if (pinned.has(p)) slide(p, -dx, -dz, over * ps * 1.5);
      else { p.x -= (dx / d) * over * ps; p.z -= (dz / d) * over * ps; }
      if (pinned.has(q)) slide(q, dx, dz, over * qs * 1.5);
      else { q.x += (dx / d) * over * qs; q.z += (dz / d) * over * qs; }
    }
    for (const b of kept) {
      const p = inPen(areas, b.x, b.z, 0.05);
      if (p.x !== b.x || p.z !== b.z) pinned.add(b);
      b.x = p.x;
      b.z = p.z;
    }
  }
  // One that was standing about and got moved stays where it now is.
  for (const b of loose) if (b.mode === "wander" && b.there) { b.tx = b.x; b.tz = b.z; }
}
