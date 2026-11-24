import { useFrame } from "@react-three/fiber";
import { useRef } from "react";
import type { Group } from "three/webgpu";
import { STAGES } from "../../types.ts";
import type { Stage } from "../../types.ts";
import { GEO } from "./geometry.ts";
import type { Materials } from "./materials.ts";

const WING = [0, 0, 0.55, 0.95, 1.25];

/**
 * A hatchling: a small soft bird whose form follows its stage. Egg, then a chick in its shell, then
 * a fledgling with wing stubs, then flying, then soaring on wide wings. A procedural stand-in until
 * modelled files exist.
 */
export function Hatchling({ stage = "hatched", mats }: { stage?: Stage; mats: Materials }) {
  const i = Math.max(0, STAGES.indexOf(stage));
  const left = useRef<Group>(null);
  const right = useRef<Group>(null);
  const whole = useRef<Group>(null);
  const flies = i >= 3;
  const s = 0.19 + i * 0.03;
  const hover = flies ? 0.3 + (i - 3) * 0.25 : 0;

  useFrame(({ clock }) => {
    if (!flies) return;
    const t = clock.elapsedTime;
    const flap = Math.sin(t * (i === 3 ? 7 : 3.2)) * (i === 3 ? 0.45 : 0.18);
    if (left.current) left.current.rotation.z = 0.1 + flap;
    if (right.current) right.current.rotation.z = -0.1 - flap;
    if (whole.current) whole.current.position.y = hover + Math.sin(t * 1.7) * 0.03;
  });

  if (i === 0) return <mesh geometry={GEO.egg} material={mats.shell} scale={0.5} castShadow />;

  const bodyY = s * 0.95 + (i === 1 ? s * 0.25 : 0);
  const span = WING[i]!;

  return (
    <group ref={whole} position={[0, hover, 0]}>
      {i === 1 ? <mesh geometry={GEO.bowl} material={mats.shell} position={[0, s * 1.12, 0]} scale={[s * 1.3, s * 1.12, s * 1.3]} castShadow /> : null}
      <mesh geometry={GEO.sphere} material={mats.body} position={[0, bodyY, 0]} scale={[s, s * 0.94, s * 1.1]} castShadow />
      <mesh geometry={GEO.sphere} material={mats.body} position={[0, bodyY + s * 0.98, s * 0.5]} scale={s * 0.64} castShadow />
      <mesh geometry={GEO.sphere} material={mats.tint} position={[0, bodyY + s * 0.92, s * 1.14]} scale={[s * 0.15, s * 0.12, s * 0.26]} />
      <mesh geometry={GEO.sphere} material={mats.ink} position={[s * 0.27, bodyY + s * 1.1, s * 1.02]} scale={s * 0.075} />
      <mesh geometry={GEO.sphere} material={mats.ink} position={[-s * 0.27, bodyY + s * 1.1, s * 1.02]} scale={s * 0.075} />
      {span > 0 ? (
        <>
          <group ref={left} position={[-s * 0.8, bodyY + s * 0.25, 0]} rotation={[0, 0, flies ? 0.1 : 1.0]}>
            <mesh geometry={GEO.sphere} material={mats.tint} position={[-s * 0.85 * span, 0, 0]} scale={[s * 0.95 * span, s * 0.11, s * 0.55]} castShadow />
          </group>
          <group ref={right} position={[s * 0.8, bodyY + s * 0.25, 0]} rotation={[0, 0, flies ? -0.1 : -1.0]}>
            <mesh geometry={GEO.sphere} material={mats.tint} position={[s * 0.85 * span, 0, 0]} scale={[s * 0.95 * span, s * 0.11, s * 0.55]} castShadow />
          </group>
          <mesh geometry={GEO.sphere} material={mats.tint} position={[0, bodyY + s * 0.1, -s * 1.15]} rotation={[0.45, 0, 0]} scale={[s * 0.36, s * 0.1, s * (0.5 + i * 0.08)]} castShadow />
        </>
      ) : null}
    </group>
  );
}
