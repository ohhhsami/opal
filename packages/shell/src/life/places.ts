// Where each hatchling with something to do goes, and which way it faces there: asleep in the nest, round a table,
// on a step at a board, or sat at its TV. Called each frame; the life decides who has which duty.
import { AT_BOARD, nestSpot, seatAt, STEP, type Table } from "./areas.ts";
import type { Areas } from "./areas.ts";
import type { Body, Meeting, Mode } from "./body.ts";
import { type Layout, PER_BOARD, workSpot } from "./layout.ts";

/** Facing the TV, which is behind the pen: its back to you. */
export const AT_TV = Math.PI;
/** In a phone booth it faces you, turned a little toward the pen. */
export const IN_BOOTH = -0.25;

/** Those with this duty, in the order they took it up: the first to come gets the first place. */
export function queue(bodies: Iterable<Body>, mode: Mode): Body[] {
  return [...bodies].filter((b) => b.mode === mode).sort((p, q) => p.since - q.since || (p.id < q.id ? -1 : 1));
}

export function placeAll(bodies: Map<string, Body>, meetings: Meeting[], tables: Table[], areas: Areas, layout: Layout, t: number): void {
  const all = [...bodies.values()];
  queue(all, "nap").forEach((b, k) => {
    const s = nestSpot(areas, k);
    b.tx = s.x;
    b.tz = s.z;
    b.rest = s.y;
    b.face = 0.35;
  });
  const seated = new Set<string>();
  meetings.forEach((m, i) => {
    const table = tables[i];
    if (!table) return;
    const sitting = m.who.filter((id) => !seated.has(id) && bodies.get(id)?.mode === "meet");
    sitting.forEach((id, k) => {
      const b = bodies.get(id)!;
      const s = seatAt(table, k, sitting.length);
      seated.add(id);
      // Hemmed in on its way, with no headway for a moment: it steps back out, then goes round the other way.
      if (b.there || Math.hypot(b.x - b.sx, b.z - b.sz) > 0.15) { b.sx = b.x; b.sz = b.z; b.stuckAt = t; }
      else if (t - b.stuckAt > 1.5) { b.flip = -b.flip; b.stuckAt = t; b.away = t + 1; }
      const by = t < b.away ? stepOut(tables, all, b) : roundTable(tables, b, s, b.flip);
      b.tx = by.x;
      b.tz = by.z;
      b.face = Math.atan2(table.x - s.x, table.z - s.z);
      // They take turns to speak.
      b.seated = b.there;
      b.talking = b.there && Math.floor(t / 1.7 + i) % sitting.length === k;
    });
  });
  for (const b of all) if (b.mode !== "meet") b.seated = b.talking = false;
  queue(all, "work").forEach((b, k) => {
    const s = workSpot(layout.boards, k);
    b.tx = s.x;
    b.tz = s.z;
    b.rest = s.step ? (b.flies ? STEP.flyer : STEP.walker) : 0;
    b.face = AT_BOARD;
  });
  queue(all, "game").forEach((b, k) => {
    const tv = layout.tvs[k];
    if (!tv) return;
    b.tx = tv.seat.x;
    b.tz = tv.seat.z;
    b.rest = 0;
    b.face = AT_TV;
  });
  for (const b of all) b.gaming = b.mode === "game" && b.there;
  queue(all, "call").forEach((b, k) => {
    const booth = layout.booths[k];
    if (!booth) return;
    b.tx = booth.x;
    b.tz = booth.z;
    b.rest = 0;
    b.face = IN_BOOTH;
  });
  for (const b of all) b.calling = b.mode === "call" && b.there;
}

/** A phone booth for each one in one, or on its way: which hatchling, and where its booth stands. */
export function boothsOf(bodies: Iterable<Body>, layout: Layout): { id: string; x: number; z: number }[] {
  return queue(bodies, "call").flatMap((b, k) => {
    const at = layout.booths[k];
    return at ? [{ id: b.id, x: at.x, z: at.z }] : [];
  });
}

/** A TV and console for each one sat at one, or on its way: which hatchling, and where its TV stands. */
export function tvsOf(bodies: Iterable<Body>, layout: Layout): { id: string; x: number; z: number }[] {
  return queue(bodies, "game").flatMap((b, k) => {
    const tv = layout.tvs[k];
    return tv ? [{ id: b.id, x: tv.x, z: tv.z }] : [];
  });
}

/** Which board each at work stands at, by hatchling: the boards list their lines there first. */
export function boardsOf(bodies: Iterable<Body>, layout: Layout): Map<string, number> {
  const out = new Map<string, number>();
  queue(bodies, "work").forEach((b, k) => {
    const i = Math.floor(k / PER_BOARD);
    if (i < layout.boards.length) out.set(b.id, i);
  });
  return out;
}

/**
 * Where to head for a seat: straight there, or, when a table is in the way (its own or another on the way to it),
 * a point beside that table between where it is and where it is going. That point swings round as it goes, so it
 * walks round the table from whichever side it comes, outside whoever already sits there.
 */
export function roundTable(tables: Table[], b: { x: number; z: number }, seat: { x: number; z: number }, flip = 1): { x: number; z: number } {
  // The way to a point beside one table may cross another: go round that one first, a few deep at most.
  let to = seat;
  for (let deep = 0; deep < 3; deep++) {
    const t = firstInTheWay(tables, b, to);
    if (!t) break;
    to = beside(t, b, to, flip);
  }
  return to;
}

/** The first table on the way from `b` to `to`. Only the table itself is in the way: seats are a body's width out. */
function firstInTheWay(tables: Table[], b: { x: number; z: number }, to: { x: number; z: number }): Table | null {
  const dx = to.x - b.x, dz = to.z - b.z;
  const len2 = dx * dx + dz * dz;
  if (len2 < 0.04) return null;
  let first: { t: Table; u: number } | null = null;
  for (const t of tables) {
    const u = Math.max(0, Math.min(1, ((t.x - b.x) * dx + (t.z - b.z) * dz) / len2));
    if (Math.hypot(b.x + dx * u - t.x, b.z + dz * u - t.z) <= t.r + 0.15 && (!first || u < first.u)) first = { t, u };
  }
  return first?.t ?? null;
}

/** A point beside table `t`, between where `b` is and where it is going, outside the seats. */
function beside(t: Table, b: { x: number; z: number }, to: { x: number; z: number }, flip: number): { x: number; z: number } {
  const ex = b.x - t.x, ez = b.z - t.z, sx = to.x - t.x, sz = to.z - t.z;
  const el = Math.hypot(ex, ez) || 1, sl = Math.hypot(sx, sz) || 1;
  let mx = ex / el + sx / sl, mz = ez / el + sz / sl;
  // Straight across from where it is going: go round the side it is already on.
  if (Math.hypot(mx, mz) < 0.2) { mx = -sz / sl; mz = sx / sl; if (mx * ex + mz * ez < 0) { mx = -mx; mz = -mz; } }
  // The other way round: mirrored across the line from the table to where it is going.
  if (flip < 0) { const k = 2 * ((mx * sx + mz * sz) / sl) / sl; mx = k * sx - mx; mz = k * sz - mz; }
  const ml = Math.hypot(mx, mz) || 1;
  const ring = t.r + 0.95;
  return { x: t.x + (mx / ml) * ring, z: t.z + (mz / ml) * ring };
}

/** A step back out of a corner: away from the nearest table and from those sat close by. */
function stepOut(tables: Table[], all: Body[], b: Body): { x: number; z: number } {
  let x = 0, z = 0;
  const t = tables.reduce<Table | null>((n, c) => (!n || Math.hypot(c.x - b.x, c.z - b.z) < Math.hypot(n.x - b.x, n.z - b.z) ? c : n), null);
  if (t) { const d = Math.hypot(b.x - t.x, b.z - t.z) || 1; x += (b.x - t.x) / d; z += (b.z - t.z) / d; }
  for (const o of all) {
    if (o === b || !o.seated) continue;
    const d = Math.hypot(b.x - o.x, b.z - o.z);
    if (d > 0.01 && d < 0.8) { x += (b.x - o.x) / d / d * 0.3; z += (b.z - o.z) / d / d * 0.3; }
  }
  const n = Math.hypot(x, z) || 1;
  return { x: b.x + (x / n) * 0.6, z: b.z + (z / n) * 0.6 };
}
