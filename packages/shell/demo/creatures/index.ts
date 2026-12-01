// Six creatures written as documents, each unlike the ten of the room and unlike the others: hands that float,
// a head alone, a thing on two legs, a thing on four, a flat front, one eye and a ring. They are what a
// hatchling would write, read through the same clamp.
import { clampCreature } from "@egg/schema/creature";
import type { CreatureDoc } from "@egg/schema/creature";
import gumdrop from "./gumdrop.json" with { type: "json" };
import halo from "./halo.json" with { type: "json" };
import peach from "./peach.json" with { type: "json" };
import prickle from "./prickle.json" with { type: "json" };
import telly from "./telly.json" with { type: "json" };
import tuffet from "./tuffet.json" with { type: "json" };

export const RAW: Record<string, unknown> = { gumdrop, peach, prickle, tuffet, telly, halo };
/** Each sample clamped, and what the clamp had to say about it (nothing, when it is well written). */
export const SAMPLES: { doc: CreatureDoc; fixed: string[] }[] = Object.values(RAW).map((raw) => clampCreature(raw));
