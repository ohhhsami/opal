import type { Engine } from "../../engine/engine.ts";
import { easeOut } from "../../engine/pose.ts";

/** `shadow` is how much of its pool on the floor shows. */
export type MomentPose = { y: number; dx: number; grow: number; spin: number; shadow: number };
const NONE: MomentPose = { y: 0, dx: 0, grow: 1, spin: 0, shadow: 1 };

/**
 * How a moment moves the object it is about: a newcomer is not there until it hatches from the egg the stork
 * brought (`Arrival.tsx` draws the stork and the egg), growth swells and turns it, a launch grows it.
 */
export function momentPose(engine: Engine, id: string, now: number): MomentPose {
  const t = engine.momentT(id, now);
  if (t < 0) return NONE;
  const kind = engine.moment?.kind;
  if (kind === "arrival") {
    const a = engine.arrival(now)?.frame;
    if (!a) return NONE;
    const egg = a.egg.shown ? 0.75 * Math.max(0, 1 - a.egg.y / 1.4) : 0;
    return { y: a.hop, dx: 0, grow: a.pet, spin: 0, shadow: Math.max(egg, a.pet) };
  }
  if (kind === "growth") return { y: 0, dx: 0, grow: 1 + 0.2 * Math.sin(Math.PI * t), spin: easeOut(t) * Math.PI * 2, shadow: 1 };
  return { y: 0, dx: 0, grow: easeOut(t * 1.7), spin: 0, shadow: 1 };
}
