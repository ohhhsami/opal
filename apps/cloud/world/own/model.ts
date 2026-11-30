// The scene document as the page reads it: which list a kind is kept in, a thing's place, size and turn whatever
// kind it is, and the numbers a body has. Pure: no scene objects, so the tests and every part can use it.
import { BLOCK, type Block, type Effect, type OwnScene, type Rule, type Screen, type Shape, type Spawn, type Vec, type Words, type Zone } from "@egg/schema/own-world";

export type Kind = "block" | "shape" | "screen" | "text" | "spawn" | "zone" | "effect" | "rule";
export type Ref = { kind: Kind; id: string };
export type Entity = Block | Shape | Screen | Words | Spawn | Zone | Effect | Rule;
/** The kinds that stand somewhere. */
export type Placed = Block | Shape | Screen | Words | Spawn | Zone;
export type V3 = { x: number; y: number; z: number };

type ListKey = "blocks" | "shapes" | "screens" | "texts" | "spawns" | "zones" | "effects" | "rules";
export const LISTS: Record<Kind, ListKey> = { block: "blocks", shape: "shapes", screen: "screens", text: "texts", spawn: "spawns", zone: "zones", effect: "effects", rule: "rules" };
export const KINDS = Object.keys(LISTS) as Kind[];
export const PLACED: Kind[] = ["block", "shape", "screen", "text", "spawn", "zone"];

export const listOf = (scene: OwnScene, kind: Kind): Entity[] => scene[LISTS[kind]] as Entity[];
export const find = (scene: OwnScene, ref: Ref | null): Entity | null => (ref ? listOf(scene, ref.kind).find((e) => e.id === ref.id) ?? null : null);
/** The kind of whatever has this id. Ids are one set for the whole scene. */
export function refOf(scene: OwnScene, id: string): Ref | null {
  for (const kind of KINDS) if (listOf(scene, kind).some((e) => e.id === id)) return { kind, id };
  return null;
}
export const copyOf = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;
export const v3 = (v: Vec): V3 => ({ x: v[0], y: v[1], z: v[2] });
export const round4 = (n: number): number => Math.round(n * 1e4) / 1e4;

/** A body is 0.6 wide and 1.8 high, times its scale: 3 by 9 at the usual 5. */
export const BODY = { width: 0.6, height: 1.8, scale: 5 } as const;
export const bodyScale = (scale: number): number => Math.max(0.25, Number.isFinite(scale) ? scale : BODY.scale);
export const bodySize = (scale: number): V3 => { const s = bodyScale(scale); return { x: BODY.width * s, y: BODY.height * s, z: BODY.width * s }; };
/** A line of words is a plane this large at size 1. */
export const WORDS_PLANE = { width: 4.5, height: 1.2 } as const;

/** The box a shape bumps and holds as: its size, with a plane a tenth as thick and a panel never thinner than 0.05. */
export function solidSize(shape: Pick<Shape, "shape" | "size">): V3 {
  const [x, y, z] = shape.size;
  if (shape.shape === "plane") return { x, y: Math.max(0.1, y * 0.1), z };
  if (shape.shape === "panel") return { x: Math.max(0.2, x), y: Math.max(0.2, y), z: Math.max(0.05, z) };
  return { x: Math.max(0.1, x), y: Math.max(0.1, y), z: Math.max(0.1, z) };
}

/** The box round a thing: its middle, its size and its turn (radians). What is picked, framed and moved. */
export function frameOf(kind: Kind, e: Entity): { at: V3; size: V3; turn: V3 } | null {
  const none = { x: 0, y: 0, z: 0 };
  switch (kind) {
    case "block": { const b = e as Block; return { at: v3(b.at), size: v3(b.size), turn: none }; }
    case "shape": { const s = e as Shape; return { at: v3(s.at), size: solidSize(s), turn: s.facing === "fixed" ? v3(s.turn) : none }; }
    case "screen": { const s = e as Screen; return { at: v3(s.at), size: { x: s.size[0], y: s.size[1], z: Math.max(0.05, s.size[2] * 0.1) }, turn: s.facing === "fixed" ? v3(s.turn) : none }; }
    case "text": { const w = e as Words; const k = Math.max(0.2, w.size); return { at: v3(w.at), size: { x: WORDS_PLANE.width * k, y: WORDS_PLANE.height * k, z: 0.12 }, turn: w.facing === "fixed" ? v3(w.turn) : none }; }
    case "spawn": { const p = e as Spawn; return { at: v3(p.at), size: bodySize(p.scale), turn: { x: 0, y: p.turn, z: 0 } }; }
    case "zone": { const z = e as Zone; return { at: v3(z.at), size: v3(z.size), turn: none }; }
    default: return null;
  }
}

/** What each kind may have done to it in Build. A block keeps to the grid and is never turned; a zone is never turned. */
export const canSize = (kind: Kind): boolean => kind !== "effect" && kind !== "rule";
export const canTurn = (kind: Kind): boolean => kind === "shape" || kind === "screen" || kind === "text" || kind === "spawn";
/** Size along one axis: not words or a body, which have one number for all three. */
export const sizesByAxis = (kind: Kind): boolean => kind === "block" || kind === "shape" || kind === "screen" || kind === "zone";

/** The world's box in units: x and z about the middle, the floor at 0. A world's width, length and height are units. */
export type Box = { minX: number; maxX: number; minY: number; maxY: number; minZ: number; maxZ: number };
export function boxOf(world: { width: number; length: number; height: number }): Box {
  const w = Math.max(BLOCK * 2, world.width), l = Math.max(BLOCK * 2, world.length), h = Math.max(BLOCK * 2, world.height);
  return { minX: -w / 2, maxX: w / 2, minY: 0, maxY: h, minZ: -l / 2, maxZ: l / 2 };
}

/** A name no other thing in the scene has: `block-7`. */
export function freshId(scene: OwnScene, kind: Kind, also: ReadonlySet<string> = new Set()): string {
  const taken = new Set<string>(also);
  for (const k of KINDS) for (const e of listOf(scene, k)) taken.add(e.id);
  for (let n = listOf(scene, kind).length + 1; ; n += 1) if (!taken.has(`${kind}-${n}`)) return `${kind}-${n}`;
}
