// Where a hind leg hangs: from a hip that goes with the trunk, so however the trunk tips, rises or rocks, the leg
// stays joined to it. The leg swings about that hip and stretches to keep its paw on the floor.
// Plain numbers, so it runs and tests without a GPU.
import type { Limb } from "./form.ts";
import type { Foot } from "./motion.ts";

/** How the trunk is held this frame: tipped forward, rolled to the side, and how high its hips are. */
export type Hips = { pitch: number; roll: number; y: number; base: number };
/** The leg's pivot in the body, how far it swings forward (radians, + is back), and how much longer it is than at rest. */
export type Leg = { at: [number, number, number]; turn: number; tall: number };

/**
 * The right hind leg (`side` 1) or the left (-1). `stand` is how far up on all fours: the hip moves from where it
 * sits to `feet.haunch`, both points on the trunk. `foot` steps it forward and lifts it.
 */
export function hindLeg(feet: Limb, side: 1 | -1, hips: Hips, stand: number, foot: Foot): Leg {
  const p = feet.pivot;
  const h = feet.haunch ?? p;
  // The hip on the trunk, in the trunk's own frame, measured from the hips.
  const x = (p[0] + (h[0] - p[0]) * stand) * side;
  const y = p[1] + (h[1] - p[1]) * stand - hips.base;
  const z = p[2] + (h[2] - p[2]) * stand;
  // Rolled about z, then tipped forward about x, as the hips' rotation turns it.
  const cx = Math.cos(hips.pitch), sx = Math.sin(hips.pitch);
  const cz = Math.cos(hips.roll), sz = Math.sin(hips.roll);
  const ry = x * sz + y * cz;
  const at: [number, number, number] = [x * cz - y * sz, hips.y + ry * cx - z * sx, ry * sx + z * cx];
  // Down to the floor from there, less however far the paw is lifted; a step forward swings it about the hip.
  const reach = Math.max(0.02, at[1] - foot.lift);
  const swing = Math.atan2(foot.fore, reach);
  const tall = Math.min(2.4, Math.max(0.5, reach / Math.cos(swing) / p[1]));
  return { at, turn: -swing + foot.lift * 5, tall };
}
