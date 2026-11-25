import type { Engine } from "../../engine/engine.ts";
import { easeOut } from "../../engine/pose.ts";

export type MomentPose = { y: number; dx: number; grow: number; spin: number };
const NONE: MomentPose = { y: 0, dx: 0, grow: 1, spin: 0 };

/** How a moment moves the object it is about: an arrival flies it in, growth swells and turns it, a launch grows it. */
export function momentPose(engine: Engine, id: string, now: number): MomentPose {
  const t = engine.momentT(id, now);
  if (t < 0) return NONE;
  const kind = engine.moment?.kind;
  if (kind === "arrival") {
    const e = easeOut(t / 0.75);
    return { y: (1 - e) * 4.2, dx: (1 - e) * -2.4, grow: 0.6 + 0.4 * e, spin: 0 };
  }
  if (kind === "growth") return { y: 0, dx: 0, grow: 1 + 0.2 * Math.sin(Math.PI * t), spin: easeOut(t) * Math.PI * 2 };
  return { y: 0, dx: 0, grow: easeOut(t * 1.7), spin: 0 };
}
