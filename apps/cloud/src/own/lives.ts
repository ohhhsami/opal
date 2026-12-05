// Worlds of someone's own with people in them now, as the shared world lists and shows them (plan/36-own-worlds.md):
// where each one stands, which have gone quiet, and which a search finds. Pure: the shared world's object holds the list.
import { WORLD, type CellRange } from "@egg/schema/world";
import { OWN_KINDS, OWN_LIMITS, OWN_MINI, type OwnLive, type OwnLiveSeen, type OwnMini, type Vec } from "@egg/schema/own-world";

/** A world says it is live every 20 s. One that has said nothing for this long is no longer shown. */
export const LIVE_MS = 60_000;
/** Two live worlds stand at least this far apart, in the shared world's units. */
export const GAP = 40;
/** Cells round the ones asked for that live worlds are also sent from. */
export const LIVES_PAD = 5;
const RINGS = 24;
const FOUND = 60;
export type Lived = { live: OwnLive; seen: number };
type Spot = { x: number; z: number };

const n = (v: unknown, min: number, max: number, fallback: number): number => (typeof v === "number" && Number.isFinite(v) ? Math.max(min, Math.min(max, v)) : fallback);
const fixed = (v: number): number => Math.round(v * 1000) / 1000;

/** What a world says of itself, brought into line before it is kept. */
export function tidyLive(s: OwnLive): OwnLive {
  return {
    id: String(s.id), name: String(s.name ?? "").slice(0, OWN_LIMITS.name), about: String(s.about ?? "").slice(0, OWN_LIMITS.about), owner: String(s.owner ?? "").slice(0, 40),
    kind: OWN_KINDS.includes(s.kind) ? s.kind : "room", width: n(s.width, 1, 4096, 60), length: n(s.length, 1, 4096, 40), height: n(s.height, 1, 4096, 30),
    people: Math.round(n(s.people, 0, 100_000, 0)), x: fixed(n(s.x, -1e6, 1e6, 0)), y: fixed(n(s.y, 0, 1e4, 20)), z: fixed(n(s.z, -1e6, 1e6, 0)),
  };
}

/**
 * The nearest free place to where the first visitor came from: there, else round it in rings a gap apart, six more
 * places each ring. With every ring full it stands where it was asked to.
 */
export function freeSpot(want: Spot, taken: readonly Spot[]): Spot {
  const free = (at: Spot): boolean => taken.every((t) => Math.hypot(t.x - at.x, t.z - at.z) >= GAP - 0.01);
  if (free(want)) return { x: fixed(want.x), z: fixed(want.z) };
  for (let ring = 1; ring <= RINGS; ring += 1) {
    for (let i = 0; i < ring * 6; i += 1) {
      const angle = (i / (ring * 6)) * Math.PI * 2;
      const at = { x: fixed(want.x + Math.sin(angle) * ring * GAP), z: fixed(want.z + Math.cos(angle) * ring * GAP) };
      if (free(at)) return at;
    }
  }
  return { x: fixed(want.x), z: fixed(want.z) };
}

/** A world that is new to the list is given its place; one already there keeps the place it has. */
export function placed(summary: OwnLive, lives: ReadonlyMap<string, Lived>, relocate = false): OwnLive {
  const live = tidyLive(summary);
  const was = lives.get(live.id)?.live;
  if (was && !relocate) return { ...live, x: was.x, y: was.y, z: was.z };
  return { ...live, ...freeSpot(live, [...lives.values()].map((l) => l.live).filter((l) => l.id !== live.id)) };
}

export const staleLives = (lives: ReadonlyMap<string, Lived>, now: number): string[] => [...lives].filter(([, l]) => now - l.seen > LIVE_MS).map(([id]) => id);

/** Those whose name, line about them or owner holds the words asked for. Most people first. Nothing asked: all of them. */
export function findLives(lives: readonly OwnLive[], q: string): OwnLive[] {
  const asked = q.trim().toLowerCase();
  return lives.filter((l) => !asked || `${l.name}\n${l.about}\n${l.owner}`.toLowerCase().includes(asked))
    .sort((a, b) => b.people - a.people || a.name.localeCompare(b.name) || a.id.localeCompare(b.id)).slice(0, FOUND);
}

/** Those standing in these cells, and a little way round them. */
export function livesIn(lives: readonly OwnLive[], cells: CellRange): OwnLive[] {
  const cell = (v: number): number => Math.floor(v / WORLD.cell);
  return lives.filter((l) => cell(l.x) >= cells.x0 - LIVES_PAD && cell(l.x) <= cells.x1 + LIVES_PAD && cell(l.z) >= cells.z0 - LIVES_PAD && cell(l.z) <= cells.z1 + LIVES_PAD);
}

/** Where a viewer of the shared world is. */
export type At = { x: number; y: number; z: number };
const far = (live: OwnLive, at: At): number => Math.hypot(live.x - at.x, live.y - at.y, live.z - at.z);
/** Near enough to be sent what is inside: the miniature and the people. With no viewer said, everything is far. */
export const bandOf = (live: OwnLive, at: At | null): "near" | "far" => (at && far(live, at) <= OWN_MINI.near ? "near" : "far");
/** The live worlds a viewer is near, the nearest first: those whose people are asked after afresh. */
export const nearest = (lives: readonly OwnLive[], at: At | null, most: number): OwnLive[] =>
  (at ? lives.filter((l) => bandOf(l, at) === "near").sort((a, b) => far(a, at) - far(b, at) || a.id.localeCompare(b.id)).slice(0, most) : []);

/** One live world as a viewer is sent it. Far: what it is. Near: its people, and its miniature unless the page holds that one. */
export function seenLive(live: OwnLive, at: At | null, mini: OwnMini | null, held: ReadonlySet<string>, dots: readonly Vec[]): OwnLiveSeen {
  if (bandOf(live, at) === "far") return { ...live, band: "far", miniKey: "", mini: null, dots: [] };
  return { ...live, band: "near", miniKey: mini?.key ?? "", mini: mini && !held.has(mini.key) ? mini : null, dots: dots.slice(0, OWN_MINI.dots) };
}

/** A miniature as the shared world keeps it: no more of anything than a dome shows. */
export function tidyMini(mini: OwnMini): OwnMini {
  return { key: String(mini.key).slice(0, 120), blocks: (mini.blocks ?? []).slice(0, OWN_MINI.blocks), shapes: (mini.shapes ?? []).slice(0, OWN_MINI.shapes), screens: (mini.screens ?? []).slice(0, OWN_MINI.screens) };
}
