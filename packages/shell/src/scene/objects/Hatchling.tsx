import { useFrame } from "@react-three/fiber";
import { useMemo } from "react";
import { STAGES } from "../../types.ts";
import type { Species, Stage } from "../../types.ts";
import { GEO } from "./geometry.ts";
import type { Materials } from "./materials.ts";
import { makePet } from "./pets/pet.ts";

type Props = { stage?: Stage; species: Species; mats: Materials; phase?: number; busy?: boolean; hover?: boolean; still?: boolean };

/**
 * A hatchling: a small sculpted creature of its own species whose form follows its stage. An egg, then
 * peeking out of its shell, then standing on its own, then flying, then soaring on wide wings.
 */
export function Hatchling({ stage = "hatched", species, mats, phase = 0, busy = false, hover = false, still = false }: Props) {
  const i = Math.max(0, STAGES.indexOf(stage));
  const pet = useMemo(() => (i === 0 ? null : makePet(species, i, mats, phase)), [species, i, mats, phase]);
  useFrame(({ clock }) => pet?.tick(clock.elapsedTime, { busy, hover, still }));
  if (!pet) return <mesh geometry={GEO.egg} material={mats.shell} scale={0.5} castShadow />;
  return <primitive object={pet.group} />;
}
