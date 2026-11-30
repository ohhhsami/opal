// Where a platform is: arithmetic on the world's clock (plan/36-own-worlds.md). The shared state says only that it
// was set moving, how far, how long and when; every page works out the same place from the same clock. Pure.
import type { Vec } from "@egg/schema/own-world";
import type { V3 } from "./model.ts";

/** What `move:<id>` holds. `at` is the world's time in ms when it set off. */
export type Move = { delta: Vec; ms: number; loop: "once" | "pingpong" | "loop"; at: number };

export function moveOf(value: unknown): Move | null {
  const m = value as Partial<Move> | null;
  if (!m || typeof m !== "object" || !Array.isArray(m.delta) || m.delta.length < 3 || !m.delta.every((n) => Number.isFinite(n))) return null;
  if (!Number.isFinite(m.ms) || !Number.isFinite(m.at)) return null;
  return { delta: [m.delta[0]!, m.delta[1]!, m.delta[2]!], ms: Math.max(1, m.ms!), loop: m.loop === "once" || m.loop === "loop" ? m.loop : "pingpong", at: m.at! };
}

/** How far along its way a platform is, 0 to 1. Once: there and stays. Pingpong: there and back for ever. Loop: there, then from the start again. */
export function along(move: Move, now: number): number {
  const t = (now - move.at) / move.ms;
  if (!(t > 0)) return 0;
  if (move.loop === "once") return Math.min(1, t);
  if (move.loop === "loop") return t % 1;
  const lap = t % 2;
  return lap <= 1 ? lap : 2 - lap;
}

/** How far from where it was written a platform is now. */
export function offsetOf(move: Move | null, now: number): V3 {
  if (!move) return { x: 0, y: 0, z: 0 };
  const k = along(move, now);
  return { x: move.delta[0] * k, y: move.delta[1] * k, z: move.delta[2] * k };
}
