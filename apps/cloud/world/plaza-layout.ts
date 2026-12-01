// Where a pillar's plaza and its two yards lie. A yard is the room's own floor plan (packages/shell life: a pen to
// play in, a nest, a table beside the pen) laid on the ground at the hatchlings' size, and laid mirrored: the nest
// and the table are to the right of the pen, clear of the panel that sits at the top left of the window. The plaza is a long
// rounded mat with the tower in its middle and a yard at each end. It lies along the line out from the middle of
// the world, where pillars stand furthest apart, so neighbours' plazas never run into each other. Plain arithmetic,
// so what draws the mats and what moves the hatchlings agree.
import { PERSON } from "./config.ts";

/** One yard: where the room's floor origin lies in the world, and which way its front faces (turned about y). */
export type YardFrame = { x: number; z: number; yaw: number };
type Standing = { x: number; z: number; radius: number };

export const YARD = {
  /** World units to one of the room's. */
  scale: PERSON.plaza,
  /** How wide a room the life is told it has. */
  reach: 3.6,
  /** The room's plan is heavier to one side (the nest, the table): it is laid this far the other way, so the yard sits square to the pillar. */
  shift: 0.55,
  /** How far out from the pillar's side the room's origin lies. */
  out: 9,
  /** The pen, in the room's units: its middle and half its size, as `areasFor(3.6)` gives them. */
  pen: { x: 0, z: 1, rx: 2.35, rz: 1.2 },
} as const;

/** Half the plaza's size: across, and along from the pillar's middle to either end. */
export const plazaSize = (radius: number): { across: number; along: number } => ({ across: 46, along: radius + YARD.out + (YARD.pen.z + YARD.pen.rz + 0.5) * YARD.scale + 5 });

/** Which way a pillar's plaza lies: its length along the line out from the middle of the world. The middle one faces the way people arrive. */
export const plazaYaw = (pillar: Standing): number => (Math.hypot(pillar.x, pillar.z) < 1 ? 0 : Math.atan2(pillar.x, pillar.z));

/** A pillar's yards: one at each end of its plaza, each facing out. */
export function yardsOf(pillar: Standing): YardFrame[] {
  const yaw = plazaYaw(pillar);
  const out = pillar.radius + YARD.out;
  const aside = YARD.shift * YARD.scale;
  return [yaw, yaw + Math.PI].map((turn) => {
    const c = Math.cos(turn), s = Math.sin(turn);
    return { x: pillar.x - aside * c + out * s, z: pillar.z + out * c + aside * s, yaw: turn };
  });
}

/** A place on a yard's floor, in the room's units, as a place in the world. The room's left is the yard's right. */
export function onYard(frame: YardFrame, x: number, z: number): { x: number; z: number } {
  const c = Math.cos(frame.yaw), s = Math.sin(frame.yaw);
  return { x: frame.x + (-x * c + z * s) * YARD.scale, z: frame.z + (z * c + x * s) * YARD.scale };
}
