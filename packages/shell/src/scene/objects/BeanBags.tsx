import { useFrame } from "@react-three/fiber";
import { useRef } from "react";
import type { Group } from "three/webgpu";
import type { Engine } from "../../engine/engine.ts";
import { BAG, bagsOf } from "../../life/areas.ts";
import { pressed } from "../../life/naps.ts";
import { bagGeometry } from "./beanBag.ts";
import type { Materials } from "./materials.ts";

/** Each bag's own colour, from the egg's eight, in an order that keeps neighbours apart. */
const COLOURS = ["#8c5cf5", "#14b8b0", "#ff7a2f", "#4d6bfa", "#f2489b", "#21c26b", "#f7b52c", "#f0464f"];
const EACH = Array.from({ length: BAG.max }, (_, k) => k);

const SACK = bagGeometry();

/**
 * The sleep area: bean bags in a loose cluster, back left, each its own colour. There are as many as the life says,
 * a new one swelling up as the egg gains a hatchling. Each gives under whoever lies on it, and the cluster moves
 * aside with the life when TVs take the middle of the back row.
 */
export function BeanBags({ engine, mats }: { engine: Engine; mats: Materials }) {
  const root = useRef<Group>(null);
  useFrame((_, delta) => {
    const life = engine.living.life;
    const spots = bagsOf(life.layout.nest);
    const weight = pressed(life.bodies.values(), life.areas);
    const k = engine.reduced ? 1 : 1 - Math.exp(-delta * 7);
    root.current?.children.forEach((bag, i) => {
      const at = spots[i];
      const s = bag.userData as { size?: number; sunk?: number; placed?: boolean };
      const size = (s.size ?? 0) + ((at ? at.size : 0) - (s.size ?? 0)) * k;
      const sunk = (s.sunk ?? 0) + ((weight[i] ?? 0) - (s.sunk ?? 0)) * k;
      s.size = size;
      s.sunk = sunk;
      if (at) {
        // A bag that was not there before swells up where it lies; one already there slides with the cluster.
        const to = s.placed ? k : 1;
        bag.position.x += (at.x - bag.position.x) * to;
        bag.position.z += (at.z - bag.position.z) * to;
        bag.rotation.y = at.turn;
        s.placed = true;
        if (Math.abs(at.x - bag.position.x) > 0.002 || Math.abs(at.size - size) > 0.002 || Math.abs((weight[i] ?? 0) - sunk) > 0.01) engine.touch(120);
      } else if (size < 0.01) s.placed = false;
      // Pressed, it gives: lower, and a little wider.
      bag.scale.set(Math.max(0.0001, size * (1 + 0.05 * sunk)), Math.max(0.0001, size * (1 - 0.14 * sunk)), Math.max(0.0001, size * (1 + 0.05 * sunk)));
      bag.visible = size > 0.01;
    });
  });
  return (
    <group ref={root}>
      {EACH.map((i) => <mesh key={i} geometry={SACK} material={mats.sack(COLOURS[i % COLOURS.length]!)} visible={false} scale={0.0001} castShadow />)}
    </group>
  );
}
