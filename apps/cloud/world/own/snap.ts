// The grid Build places and moves things by (plan/36-own-worlds.md). A block keeps its edges on the block lines,
// counted from the low edge of the world. Everything else is placed on block middles and then moved in small steps.
// Pure.
import { BLOCK, type Block, type Vec } from "@egg/schema/own-world";
import { round4, type Box, type Kind, type V3 } from "./model.ts";

const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));
/** How finely a thing moves and is sized once it is placed. */
export const stepOf = (kind: Kind): number => (kind === "zone" ? 0.25 : kind === "block" ? 1 : 0.1);
export const LIMIT = { most: 1024, wordsMost: 8, wordsLeast: 0.2, bodyMost: 12, bodyLeast: 0.25 } as const;
/** The least a size may be along an axis. A screen and a panel may be very thin. */
export const leastSize = (kind: Kind, axis: 0 | 1 | 2, thin = false): number => (kind === "block" ? 1 : axis === 2 && (kind === "screen" || thin) ? 0.05 : 0.1);

export const snap = (v: number, step: number): number => round4(Math.round(v / Math.max(0.01, step)) * step);

/** A block's middle along x or z: its low edge on a block line, and all of it inside the world. */
export function gridAcross(v: number, size: number, min: number, max: number): number {
  const half = size / 2;
  const centre = min + half + Math.round((v - min - half) / BLOCK) * BLOCK;
  return round4(clamp(centre, min + half, Math.max(min + half, max - half)));
}
/** A block's middle upward: its foot on a block line, from the floor up. */
export function gridUp(v: number, size: number, top: number): number {
  const half = size / 2;
  return round4(clamp(half + Math.round((v - half) / BLOCK) * BLOCK, half, Math.max(half, top - half)));
}
export const gridBlock = (at: Vec, size: Vec, box: Box): Vec => [gridAcross(at[0], size[0], box.minX, box.maxX), gridUp(at[1], size[1], box.maxY), gridAcross(at[2], size[2], box.minZ, box.maxZ)];

/** Where anything that is not a block is first put: the middle of the block under the pointer, kept inside the world. */
export function blockMiddle(v: number, width: number, min: number, max: number): number {
  const half = Math.min(width, max - min) / 2;
  const centre = min + BLOCK / 2 + Math.round((v - min - BLOCK / 2) / BLOCK) * BLOCK;
  return round4(clamp(centre, min + half, max - half));
}
/** A middle's height for a thing this tall, kept between the floor and the top. */
export const heightIn = (y: number, tall: number, top: number): number => round4(clamp(y, tall / 2, Math.max(tall / 2, top - tall / 2)));

/** A place brought back inside the world, for a thing of this size. Things wider than the world sit in its middle. */
export function inside(at: Vec, size: V3, box: Box, floor = -Infinity): Vec {
  const fit = (v: number, half: number, lo: number, hi: number): number => (hi - lo < half * 2 ? (lo + hi) / 2 : clamp(v, lo + half, hi - half));
  return [round4(fit(at[0], size.x / 2, box.minX, box.maxX)), round4(Math.max(floor, Math.min(at[1], Math.max(size.y / 2, box.maxY - size.y / 2)))), round4(fit(at[2], size.z / 2, box.minZ, box.maxZ))];
}

/** Whether a block here would be inside another block. Touching is not inside. */
export function taken(at: Vec, size: Vec, blocks: readonly Block[], except: string | null = null): boolean {
  return blocks.some((b) => b.id !== except && [0, 1, 2].every((i) => Math.abs(at[i]! - b.at[i]!) < (size[i]! + b.size[i]!) / 2 - 0.0001));
}

/** The axis a face looks along, as a signed unit: which side of a thing was pointed at. Ties go to x, then y, then z. */
export function faceAxis(normal: V3): Vec {
  const ax = Math.abs(normal.x), ay = Math.abs(normal.y), az = Math.abs(normal.z);
  if (ax >= ay && ax >= az) return [Math.sign(normal.x) || 1, 0, 0];
  if (ay >= az) return [0, Math.sign(normal.y) || 1, 0];
  return [0, 0, Math.sign(normal.z) || 1];
}

/** Where a new block goes when a face of something is pointed at: the block-sized space that face looks into. */
export function besideFace(hit: V3, normal: V3, size: Vec, box: Box): Vec {
  const n = faceAxis(normal);
  return gridBlock([hit.x + n[0] * (size[0] / 2 + 0.05), hit.y + n[1] * (size[1] / 2 + 0.05), hit.z + n[2] * (size[2] / 2 + 0.05)], size, box);
}

/** One arrow key's worth: a block along the world's axis nearest to where the view says that arrow points. */
export function nudgeAxis(key: "left" | "right" | "up" | "down", yaw: number): Vec {
  // Forward on the ground for this yaw is (-sin, -cos); right is (cos, -sin).
  const f: [number, number] = [-Math.sin(yaw), -Math.cos(yaw)], r: [number, number] = [Math.cos(yaw), -Math.sin(yaw)];
  const [x, z] = key === "up" ? f : key === "down" ? [-f[0], -f[1]] : key === "right" ? r : [-r[0], -r[1]];
  return Math.abs(x) >= Math.abs(z) ? [Math.sign(x) * BLOCK, 0, 0] : [0, 0, Math.sign(z) * BLOCK];
}
