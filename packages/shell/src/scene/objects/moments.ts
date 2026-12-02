import type { Engine } from "../../engine/engine.ts";
import { easeOut } from "../../engine/pose.ts";

/** `shadow` is how much of its pool on the floor shows. */
export type MomentPose = { y: number; dx: number; grow: number; spin: number; shadow: number };
const NONE: MomentPose = { y: 0, dx: 0, grow: 1, spin: 0, shadow: 1 };

/**
 * How a moment moves the object it is about: a newcomer rides the bus and steps down from it (`Arrival.tsx` draws
 * the bus; the engine has the newcomer where the bus has it), growth swells and turns it, a launch grows it.
 */
export function momentPose(engine: Engine, id: string, now: number): MomentPose {
  const a = engine.arrivalOf(id);
  // Aboard it has no pool on the floor: the bus has one. It gets its own as it steps down.
  if (a) return { y: a.y, dx: 0, grow: a.grow, spin: 0, shadow: 1 - a.aboard };
  const t = engine.momentT(id, now);
  if (t < 0) return NONE;
  const kind = engine.moment?.kind;
  if (kind === "growth") return { y: 0, dx: 0, grow: 1 + 0.2 * Math.sin(Math.PI * t), spin: easeOut(t) * Math.PI * 2, shadow: 1 };
  return { y: 0, dx: 0, grow: easeOut(t * 1.7), spin: 0, shadow: 1 };
}
