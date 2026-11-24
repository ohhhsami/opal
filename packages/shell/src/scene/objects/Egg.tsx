import { STAGES } from "../../types.ts";
import type { Stage } from "../../types.ts";
import { GEO } from "./geometry.ts";
import type { Materials } from "./materials.ts";

/** Radius of the unit egg at height v (0 base, 1 top). */
const radiusAt = (v: number): number => {
  const t = Math.acos(1 - 2 * v);
  return Math.sin(t) * (1 + 0.2 * Math.cos(t)) * 0.37;
};

/**
 * The egg. It grows with each stage and gains one band of the accent colour per stage passed.
 * From `flying` on it lifts off the floor. A procedural stand-in until modelled files exist.
 */
export function Egg({ stage = "egg", mats }: { stage?: Stage; mats: Materials }) {
  const i = Math.max(0, STAGES.indexOf(stage));
  const h = 0.84 + i * 0.07;
  const lift = i >= 3 ? 0.14 + (i - 3) * 0.12 : 0;
  return (
    <group position={[0, lift, 0]}>
      <mesh geometry={GEO.egg} material={mats.shell} scale={h} castShadow />
      {Array.from({ length: i }, (_, r) => {
        const v = 0.26 + r * 0.11;
        return (
          <mesh
            key={r}
            geometry={GEO.ring}
            material={mats.tint}
            position={[0, v * h, 0]}
            rotation={[Math.PI / 2, 0, 0]}
            scale={radiusAt(v) * h + 0.006}
          />
        );
      })}
    </group>
  );
}
